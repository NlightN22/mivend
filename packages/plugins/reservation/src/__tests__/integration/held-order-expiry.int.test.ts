import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { TransactionalConnection } from '@vendure/core';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
    withOrderCancelLocks,
} from 'shared';

import { HeldOrderExpiryService } from '../../held-order-expiry.service';
import { termsStub } from './held-order-terms.stub';

// Real Postgres: due held orders are cancelled once; excluded ones are untouched; a confirmation wins a race.
@Entity('order')
class TestOrder {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', default: 'ArrangingPayment' }) state!: string;
    @Column({ name: 'orderPlacedAt', type: 'timestamp', nullable: true }) placedAt!: Date | null;
    @Column({ name: 'customFieldsReservationstate', type: 'varchar' })
    reservationState!: string;
    @Column({ name: 'customFieldsApprovalstate', type: 'varchar', nullable: true })
    approvalState!: string | null;
    @Column({ name: 'customFieldsIsexternal', type: 'boolean', nullable: true })
    isExternal!: boolean | null;
    @Column({ name: 'customFieldsErporderid', type: 'varchar', nullable: true })
    erpOrderId!: string | null;
}

@Entity('reservation')
class TestReservation {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) orderId!: string;
    @Column({ type: 'varchar', default: 'manual' }) creationMethod!: string;
    @Column({ type: 'varchar', default: 'active' }) status!: string;
    @Column({ type: 'timestamp', nullable: true }) expiresAt!: Date | null;
}

@Entity('reservation_term_request')
class TestTermRequest {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) orderId!: string;
    @Column({ type: 'varchar' }) status!: string;
}

@Entity('payment')
class TestPayment {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) orderId!: number;
    @Column({ type: 'varchar' }) state!: string;
}

const { schema, extra } = testSchemaOptions('held_order_expiry');
let dataSource: DataSource;
let connection: TransactionalConnection;
let service: HeldOrderExpiryService;
const ctx = {} as never;
let cancelCalls = 0;
let beforeLockedCheck: ((id: string) => Promise<void>) | undefined;

// Same shape as the real cancel: the cancel locks, the caller's stillDue under them, then the state write.
const cancellation = {
    cancel: async (
        _ctx: unknown,
        orderId: string,
        _reason: string,
        options: { stillDue: (c: never, o: never) => Promise<boolean> },
    ) => {
        cancelCalls += 1;
        await beforeLockedCheck?.(orderId);
        return withOrderCancelLocks(connection, ctx, orderId, async txCtx => {
            const order = await dataSource
                .getRepository(TestOrder)
                .findOneByOrFail({ id: Number(orderId) });
            if (order.state === 'Cancelled') return { kind: 'already-cancelled' };
            if (!(await options.stillDue(txCtx as never, order as never))) {
                return { kind: 'reserve-not-due' };
            }
            await (txCtx as unknown as { em: DataSource['manager'] }).em
                .getRepository(TestOrder)
                .update(Number(orderId), { state: 'Cancelled' });
            return { kind: 'cancelled', eventSent: false };
        });
    },
};

const held = async (daysAgo: number, fields: Partial<TestOrder> = {}): Promise<TestOrder> =>
    dataSource.getRepository(TestOrder).save({
        placedAt: new Date(Date.now() - daysAgo * 86_400_000),
        reservationState: 'AWAITING_CONFIRMATION',
        ...fields,
    } as TestOrder);

const stateOf = async (id: number): Promise<string> =>
    (await dataSource.getRepository(TestOrder).findOneByOrFail({ id })).state;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestOrder, TestReservation, TestPayment, TestTermRequest],
        synchronize: true,
    });
    await dataSource.initialize();
    connection = createTestConnection(dataSource);
    service = new HeldOrderExpiryService(
        connection,
        { create: async () => ctx } as never,
        cancellation as never,
        termsStub(async id => {
            const [row] = await dataSource.query(
                'SELECT "orderPlacedAt" AS "at" FROM "order" WHERE id = $1',
                [id],
            );
            return row?.at ? new Date(row.at) : null;
        }) as never,
    );
});

afterEach(async () => {
    cancelCalls = 0;
    beforeLockedCheck = undefined;
    await dataSource.query(
        'TRUNCATE "order", reservation, payment, reservation_term_request RESTART IDENTITY',
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('held order expiry', () => {
    it('cancels a past-deadline held order once; a repeat sweep is a no-op', async () => {
        const late = await held(4);
        const fresh = await held(2);

        expect((await service.expireDue()).cancelled).toBe(1);
        expect((await service.expireDue()).cancelled).toBe(0);

        expect(await stateOf(late.id)).toBe('Cancelled');
        expect(await stateOf(fresh.id)).toBe('ArrangingPayment');
    });

    it('also takes a failed or released order and one that only holds released rows', async () => {
        const failed = await held(4, { reservationState: 'FAILED' });
        const released = await held(4, { reservationState: 'RELEASED' });
        const staleRows = await held(4);
        await dataSource
            .getRepository(TestReservation)
            .save({ orderId: String(staleRows.id), status: 'released' });
        const active = await held(4, { reservationState: 'RELEASED' });
        await dataSource.getRepository(TestReservation).save({ orderId: String(active.id) });

        expect((await service.expireDue()).cancelled).toBe(3);

        for (const o of [failed, released, staleRows])
            expect(await stateOf(o.id)).toBe('Cancelled');
        expect(await stateOf(active.id)).toBe('ArrangingPayment');
    });

    it('leaves excluded orders alone', async () => {
        const reserved = await held(9, { reservationState: 'RESERVED' });
        const withReservation = await held(9);
        await dataSource
            .getRepository(TestReservation)
            .save({ orderId: String(withReservation.id) });
        const approval = await held(9, { approvalState: 'AWAITING_APPROVAL' });
        const external = await held(9, { isExternal: true });
        const registered = await held(9, { erpOrderId: 'erp-1' });
        const requested = await held(9);
        await dataSource
            .getRepository(TestTermRequest)
            .save({ orderId: String(requested.id), status: 'submitted' });
        const paid = await held(9);
        await dataSource.getRepository(TestPayment).save({ orderId: paid.id, state: 'Settled' });
        const cart = await held(0, { placedAt: null });

        expect((await service.expireDue()).cancelled).toBe(0);

        expect(cancelCalls).toBe(0);
        for (const o of [
            reserved,
            withReservation,
            approval,
            external,
            registered,
            requested,
            paid,
            cart,
        ]) {
            expect(await stateOf(o.id)).toBe('ArrangingPayment');
        }
    });

    it('cancels an order whose reservation term request is already decided', async () => {
        const order = await held(9);
        await dataSource
            .getRepository(TestTermRequest)
            .save({ orderId: String(order.id), status: 'rejected' });

        expect((await service.expireDue()).cancelled).toBe(1);
    });

    it('cancels an order that only ever held softly while its confirmation term was refused', async () => {
        const order = await held(9);
        const orderId = String(order.id);
        await dataSource
            .getRepository(TestReservation)
            .save({ orderId, creationMethod: 'soft-hold' });
        await dataSource.getRepository(TestTermRequest).save({ orderId, status: 'rejected' });

        expect((await service.expireDue()).cancelled).toBe(1);
    });

    it('cancels an order whose approval is decided (not awaiting)', async () => {
        const order = await held(9, { approvalState: 'APPROVED' });

        expect((await service.expireDue()).cancelled).toBe(1);

        expect(await stateOf(order.id)).toBe('Cancelled');
    });

    const softHold = (orderId: number, hoursLeft: number): Promise<TestReservation> =>
        dataSource.getRepository(TestReservation).save({
            orderId: String(orderId),
            creationMethod: 'soft-hold',
            status: 'soft',
            expiresAt: new Date(Date.now() + hoursLeft * 3_600_000),
        } as TestReservation);

    it('skips an approval-waiting order while its soft hold lives and takes it after the hold ends', async () => {
        const order = await held(3.5, { approvalState: 'NEEDS_MANAGER_DECISION' });
        const hold = await softHold(order.id, 12);

        expect((await service.expireDue()).cancelled).toBe(0);
        expect(cancelCalls).toBe(0);

        await dataSource
            .getRepository(TestReservation)
            .update(hold.id, { expiresAt: new Date(Date.now() - 1000) });

        expect((await service.expireDue()).cancelled).toBe(1);
        expect(await stateOf(order.id)).toBe('Cancelled');
    });

    it('a released soft hold or a decided approval does not protect the order', async () => {
        const rejected = await held(5, { approvalState: 'NEEDS_MANAGER_DECISION' });
        const hold = await softHold(rejected.id, 12);
        await dataSource.getRepository(TestReservation).update(hold.id, { status: 'released' });
        const approved = await held(5, { approvalState: 'APPROVED' });
        await softHold(approved.id, 12);

        expect((await service.expireDue()).cancelled).toBe(2);
    });

    it('a soft hold taken between the sweep read and the locked check keeps the order', async () => {
        const order = await held(5, { approvalState: 'NEEDS_MANAGER_DECISION' });
        beforeLockedCheck = async () => {
            await softHold(order.id, 96);
        };

        expect((await service.expireDue()).cancelled).toBe(0);
        expect(await stateOf(order.id)).toBe('ArrangingPayment');
    });

    it('two sweeps at once cancel the order once', async () => {
        const order = await held(5);

        const counts = await Promise.all([service.expireDue(), service.expireDue()]);

        expect(counts.reduce((a, b) => a + b.cancelled, 0)).toBe(1);
        expect(await stateOf(order.id)).toBe('Cancelled');
    });

    it('a manager confirmation landing between the sweep read and the locked check is not lost', async () => {
        const order = await held(5);
        beforeLockedCheck = async id => {
            await withOrderCancelLocks(connection, ctx, id, async txCtx => {
                await (txCtx as unknown as { em: DataSource['manager'] }).em
                    .getRepository(TestOrder)
                    .update(Number(id), { reservationState: 'RESERVED' });
            });
        };

        expect((await service.expireDue()).cancelled).toBe(0);

        expect(await stateOf(order.id)).toBe('ArrangingPayment');
    });

    it('pages past 200 due orders with the keyset cursor', async () => {
        await dataSource.query(
            `INSERT INTO "order" (state, "orderPlacedAt", "customFieldsReservationstate")
             SELECT 'ArrangingPayment', now() - interval '5 days', 'AWAITING_CONFIRMATION' FROM generate_series(1, 205)`,
        );

        expect((await service.expireDue()).cancelled).toBe(205);
        expect(await dataSource.getRepository(TestOrder).countBy({ state: 'Cancelled' })).toBe(205);
    });
});
