import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { RequestContext } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { CreditFactsService } from '../../credit-facts.service';

@Entity('order')
class Order {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', default: 'ArrangingPayment' }) state!: string;
    @Column({ type: 'varchar', default: 'X1' }) code!: string;
    @Column({ type: 'varchar', default: 'RUB' }) currencyCode!: string;
    @Column({ type: 'int', nullable: true }) customerId!: number | null;
    @Column({ type: 'int', default: 100000 }) subTotalWithTax!: number;
    @Column({ type: 'int', default: 0 }) shippingWithTax!: number;
    @Column({ name: 'customFieldsUuid', type: 'varchar', nullable: true }) uuid!: string | null;
    @Column({ name: 'customFieldsApprovalstate', type: 'varchar' }) approvalState!: string;
}

@Entity('payment')
class Payment {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int', nullable: true }) orderId!: number | null;
    @Column({ type: 'varchar', default: 'Authorized' }) state!: string;
    @Column({ type: 'int', default: 0 }) amount!: number;
    @Column({ type: 'text' }) metadata!: string;
    @Column({ type: 'timestamp', default: () => 'now()' }) createdAt!: Date;
}

const { schema, extra } = testSchemaOptions('external_approvals_live_clear');
let dataSource: DataSource;
let live = { limitControlled: true, exceeded: false, overdue: false };
let service: CreditFactsService;
const ctx = {} as RequestContext;

async function seed(approvalState: string): Promise<number> {
    const [{ id }] = await dataSource.query(
        `INSERT INTO "order" ("customFieldsUuid", "customFieldsApprovalstate", "customerId") VALUES ($1, $2, 1) RETURNING id`,
        [randomUUID(), approvalState],
    );
    const metadata = JSON.stringify({
        public: { creditLimitExceeded: true },
        placement: { route: 'manager-confirmation' },
    });
    await dataSource.query(`INSERT INTO payment ("orderId", metadata) VALUES ($1, $2)`, [
        id,
        metadata,
    ]);
    return id;
}

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [Order, Payment],
        synchronize: true,
    });
    await dataSource.initialize();
    const connection = {
        getRepository: (_c: RequestContext, entity: unknown) =>
            typeof entity === 'string'
                ? { query: dataSource.manager.query.bind(dataSource.manager) }
                : dataSource.getRepository(Order),
    };
    service = new CreditFactsService(
        connection as never,
        {
            getForCustomer: async () => ({
                id: 7,
                erpId: 'cp-1',
                legalName: 'Counterparty',
                shortName: 'CP',
                managerErpId: 'mgr-1',
                creditLimit: 110000,
                creditBalance: 25771,
            }),
        } as never,
        { sumUnconfirmedRubles: async () => 0 } as never,
        { pictureFor: async () => null, daysFor: async () => 0 } as never,
        { assess: async () => live } as never,
    );
});

afterAll(async () => {
    await dataSource?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    live = { limitControlled: true, exceeded: false, overdue: false };
    await dataSource.query('TRUNCATE "order", payment RESTART IDENTITY');
});

describe('CreditFactsService.load live clear of a placed order', () => {
    it('is not required once the live assessment shows no excess and no overdue', async () => {
        const id = await seed('AWAITING_APPROVAL');
        expect(await service.load(ctx, id)).toMatchObject({ required: false });
    });

    it('stays required while the limit is exceeded or something is overdue', async () => {
        const id = await seed('AWAITING_APPROVAL');
        live = { ...live, exceeded: true };
        expect(await service.load(ctx, id)).toMatchObject({ required: true });
        live = { limitControlled: true, exceeded: false, overdue: true };
        expect(await service.load(ctx, id)).toMatchObject({ required: true });
    });

    it('does not clear an order that waits for a manager decision', async () => {
        const id = await seed('NEEDS_MANAGER_DECISION');
        expect(await service.load(ctx, id)).toMatchObject({ required: true });
    });
});
