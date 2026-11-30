import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Column, CreateDateColumn, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { BigIntMoneyStrategy, Order } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import {
    ExternalOrderService,
    OrderEventVersionService,
    OrderStatusReference,
    OrderStatusReferenceService,
    seedTestOrderStatuses,
} from '@mivend/plugin-erp-order';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { OrderStateStreamHandler } from '../../../handlers/order-state.handler';
import { RETENTION_SKIP_REASON } from '../../../handlers/order-skip-reasons';
import { SkippedOrderLookup } from '../../../handlers/skipped-order.lookup';

const moneyColumn = new BigIntMoneyStrategy().moneyColumnOptions;

class TestOrderCustomFields {
    @Column({ name: 'customFieldsErporderid', type: 'varchar', nullable: true, unique: true })
    erpOrderId!: string | null;
    @Column({ name: 'customFieldsErpstatus', type: 'varchar', nullable: true })
    erpStatus!: string | null;
    @Column({ name: 'customFieldsErpstatusat', type: 'timestamp', nullable: true })
    erpStatusAt!: Date | null;
    @Column({ name: 'customFieldsErppaidamount', type: 'float', nullable: true })
    erpPaidAmount!: number | null;
    @Column({ name: 'customFieldsErpisposted', type: 'boolean', nullable: true })
    erpIsPosted!: boolean | null;
    @Column({ name: 'customFieldsErpmarkedfordeletion', type: 'boolean', nullable: true })
    erpMarkedForDeletion!: boolean | null;
    @Column({ name: 'customFieldsErpstatusbeforeunposted', type: 'varchar', nullable: true })
    erpStatusBeforeUnposted!: string | null;
    @Column({ name: 'customFieldsErpchangedversion', type: 'varchar', nullable: true })
    erpChangedVersion!: string | null;
    @Column({ name: 'customFieldsErpstateversion', type: 'varchar', nullable: true })
    erpStateVersion!: string | null;
    @Column({ name: 'customFieldsIsexternal', type: 'boolean', default: false })
    isExternal!: boolean;
}

@Entity('order')
class TestOrder {
    @PrimaryGeneratedColumn() id!: number;
    @CreateDateColumn() createdAt!: Date;
    @Column({ type: 'varchar' }) code!: string;
    @Column({ type: 'varchar' }) state!: string;
    @Column({ type: 'varchar' }) currencyCode!: string;
    @Column({ ...moneyColumn, default: 0 }) subTotal!: number;
    @Column({ ...moneyColumn, default: 0 }) subTotalWithTax!: number;
    @Column(() => TestOrderCustomFields, { prefix: false }) customFields!: TestOrderCustomFields;
}

const { schema, extra } = testSchemaOptions('order_state_batch');
let dataSource: DataSource;
let batchHandler: OrderStateStreamHandler;
let singleHandler: OrderStateStreamHandler;
let ctx: RequestContext;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestOrder, OrderStatusReference],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE integration_inbox_event (
            id bigserial PRIMARY KEY, stream varchar NOT NULL, entity_id varchar NOT NULL,
            version varchar NOT NULL, status varchar NOT NULL, outcome varchar, outcome_reason text)`,
    );
    const managerOf = (c: RequestContext): EntityManager | undefined =>
        (c as unknown as { __manager?: EntityManager }).__manager;
    const entityMap = new Map<unknown, unknown>([
        [Order, TestOrder],
        [OrderStatusReference, OrderStatusReference],
    ]);
    const connection = {
        withTransaction: async (
            c: RequestContext,
            work: (x: RequestContext) => Promise<unknown>,
        ) =>
            managerOf(c)
                ? work(c)
                : dataSource.transaction(manager =>
                      work({ ...c, __manager: manager } as unknown as RequestContext),
                  ),
        getRepository: (c: RequestContext, entity: unknown) => {
            const target = entityMap.get(entity);
            const manager = managerOf(c) ?? dataSource.manager;
            return target
                ? manager.getRepository(target as never)
                : { query: manager.query.bind(manager) };
        },
    };
    const statusReference = new OrderStatusReferenceService(connection as never);
    const externalOrders = new ExternalOrderService(
        connection as never,
        {} as never,
        {} as never,
        { record: async () => undefined } as never,
        statusReference,
    );
    batchHandler = new OrderStateStreamHandler(
        { handleOrderState: vi.fn() } as never,
        externalOrders,
        { resolve: vi.fn() } as never,
        statusReference,
        new OrderEventVersionService(connection as never),
        new SkippedOrderLookup(connection as never),
    );
    singleHandler = batchHandler;
    ctx = {} as RequestContext;
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        'TRUNCATE TABLE "order", order_status_reference, integration_inbox_event RESTART IDENTITY CASCADE',
    );
    await seedTestOrderStatuses((sql, params) => dataSource.query(sql, params));
});

const addExternal = async (
    erpOrderId: string,
    version: string | null = null,
    erpStatus = 'APPROVED',
): Promise<void> => {
    await dataSource.getRepository(TestOrder).save({
        code: erpOrderId,
        state: 'PaymentAuthorized',
        currencyCode: 'RUB',
        customFields: {
            erpOrderId,
            isExternal: true,
            erpStatus,
            erpStateVersion: version,
        },
    } as never);
};

const stored = async (erpOrderId: string): Promise<TestOrder> =>
    dataSource
        .getRepository(TestOrder)
        .findOneOrFail({ where: { customFields: { erpOrderId } } as never });

const event = (version: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
    version,
    statusCode: 'PICKING',
    updatedAt: '2026-11-02T10:00:00Z',
    ...extra,
});

describe('OrderStateStreamHandler.applyBatch (component, real Postgres)', () => {
    it('applies the same state as the row-by-row path and stores the newest version once per order', async () => {
        await addExternal('a');
        await addExternal('b');
        const results = await batchHandler.applyBatch(ctx, [
            { entityId: 'a', payload: event('1', { paidAmount: 10 }) },
            { entityId: 'a', payload: event('2', { statusCode: 'SHIPPING', paidAmount: 20 }) },
            { entityId: 'b', payload: event('1') },
        ]);
        expect(results.map(r => r.kind)).toEqual(['applied', 'applied', 'applied']);
        const a = await stored('a');
        expect(a.customFields).toMatchObject({
            erpStatus: 'SHIPPING',
            erpPaidAmount: 2000,
            erpStateVersion: '2',
        });

        await addExternal('c');
        await singleHandler.apply(ctx, 'c', event('1', { paidAmount: 10 }));
        await singleHandler.apply(ctx, 'c', event('2', { statusCode: 'SHIPPING', paidAmount: 20 }));
        const c = await stored('c');
        expect(c.customFields).toMatchObject({
            erpStatus: a.customFields.erpStatus,
            erpPaidAmount: a.customFields.erpPaidAmount,
            erpStateVersion: a.customFields.erpStateVersion,
        });
    });

    it('drops a row whose version is not newer than the stored one without touching the order', async () => {
        await addExternal('a', '5');
        const [result] = await batchHandler.applyBatch(ctx, [
            { entityId: 'a', payload: event('3', { statusCode: 'DELIVERED' }) },
        ]);
        expect(result.kind).toBe('noop');
        expect((await stored('a')).customFields).toMatchObject({
            erpStatus: 'APPROVED',
            erpStateVersion: '5',
        });
    });

    it('never clears a stored paid amount when the event leaves it out', async () => {
        await addExternal('a');
        await batchHandler.applyBatch(ctx, [
            { entityId: 'a', payload: event('1', { paidAmount: 7 }) },
        ]);
        await batchHandler.applyBatch(ctx, [{ entityId: 'a', payload: event('2') }]);
        expect((await stored('a')).customFields.erpPaidAmount).toBe(700);
    });

    it('ends an event for an order skipped by the retention rule as a noop, and retries any other unknown order', async () => {
        await dataSource.query(
            `INSERT INTO integration_inbox_event (stream, entity_id, version, status, outcome, outcome_reason)
             VALUES ('order-changed', 'gone', '1', 'processed', 'noop', $1)`,
            [`order-changed gone: ${RETENTION_SKIP_REASON}`],
        );
        const [result] = await batchHandler.applyBatch(ctx, [
            { entityId: 'gone', payload: event('1') },
        ]);
        expect(result.kind).toBe('noop');
        await expect(
            batchHandler.applyBatch(ctx, [{ entityId: 'never-seen', payload: event('1') }]),
        ).rejects.toThrow(/not stored here yet/);
    });

    it('does not mask an order a newer order-changed event may have created', async () => {
        await dataSource.query(
            `INSERT INTO integration_inbox_event (stream, entity_id, version, status, outcome, outcome_reason)
             VALUES ('order-changed', 'x', '1', 'processed', 'noop', $1),
                    ('order-changed', 'x', '2', 'processed', 'applied', NULL)`,
            [`order-changed x: ${RETENTION_SKIP_REASON}`],
        );
        await expect(
            batchHandler.applyBatch(ctx, [{ entityId: 'x', payload: event('1') }]),
        ).rejects.toThrow(/not stored here yet/);
    });

    it('keeps retrying while a newer order-changed event of the skipped order is still pending', async () => {
        await dataSource.query(
            `INSERT INTO integration_inbox_event (stream, entity_id, version, status, outcome, outcome_reason)
             VALUES ('order-changed', 'y', '1', 'processed', 'noop', $1)`,
            [`order-changed y: ${RETENTION_SKIP_REASON}`],
        );
        await dataSource.query(
            `INSERT INTO integration_inbox_event (stream, entity_id, version, status)
             VALUES ('order-changed', 'y', '2', 'pending')`,
        );
        await expect(
            batchHandler.applyBatch(ctx, [{ entityId: 'y', payload: event('1') }]),
        ).rejects.toThrow(/not stored here yet/);
    });

    it('reopens an ERP-cancelled order on a delivered status in both paths and keeps it cancelled on another status', async () => {
        await addExternal('a', null, 'CANCELLED');
        await addExternal('b', null, 'CANCELLED');
        await addExternal('c', null, 'CANCELLED');
        await batchHandler.applyBatch(ctx, [
            { entityId: 'a', payload: event('1', { statusCode: 'DELIVERED' }) },
            { entityId: 'b', payload: event('1', { statusCode: 'PICKING' }) },
        ]);
        await singleHandler.apply(ctx, 'c', event('1', { statusCode: 'DELIVERED' }));
        expect((await stored('a')).customFields.erpStatus).toBe('DELIVERED');
        expect((await stored('b')).customFields.erpStatus).toBe('CANCELLED');
        expect((await stored('c')).customFields.erpStatus).toBe('DELIVERED');
    });
});
