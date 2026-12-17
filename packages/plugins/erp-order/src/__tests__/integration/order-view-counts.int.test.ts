import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    Column,
    CreateDateColumn,
    DataSource,
    Entity,
    EntitySchema,
    JoinColumn,
    ManyToOne,
    PrimaryGeneratedColumn,
} from 'typeorm';
import type { ListQueryBuilder, RequestContext } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import type { AccessScope } from '@mivend/plugin-access-control';
import { Counterparty } from '@mivend/plugin-counterparty';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { OrderListService, type OrderCountFilter } from '../../order-list.service';
import { OrderVisibilityService } from '../../order-visibility.service';

@Entity('customer')
class TestCustomer {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', nullable: true }) phoneNumber!: string | null;
    @Column({ name: 'customFieldsCounterpartyid', type: 'varchar', nullable: true })
    counterpartyId!: string | null;
}

@Entity('order')
class TestOrder {
    @PrimaryGeneratedColumn() id!: number;
    @CreateDateColumn() createdAt!: Date;
    @Column({ type: 'varchar' }) code!: string;
    @Column({ type: 'varchar', default: 'AddingItems' }) state!: string;
    @Column({ name: 'customFieldsReservationstate', type: 'varchar', nullable: true })
    reservationState!: string | null;
    @Column({ name: 'customFieldsErpstatus', type: 'varchar', nullable: true })
    erpStatus!: string | null;
    @Column({ name: 'customFieldsCounterpartyid', type: 'varchar', nullable: true })
    counterpartyId!: string | null;
    @Column({ name: 'customFieldsBranchid', type: 'varchar', nullable: true })
    branchId!: string | null;
    @Column({ name: 'customFieldsTradingpointid', type: 'varchar', nullable: true })
    tradingPointId!: string | null;
    @Column({ type: 'int', nullable: true }) customerId!: number | null;
    @ManyToOne(() => TestCustomer, { createForeignKeyConstraints: false })
    @JoinColumn({ name: 'customerId' })
    customer!: TestCustomer | null;
}

@Entity('trading_point')
class TestTradingPoint {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', nullable: true }) servicingBranchId!: string | null;
}

const counterpartySchema = new EntitySchema({
    name: 'counterparty',
    target: Counterparty,
    columns: {
        id: { type: Number, primary: true, generated: true },
        erpId: { type: String },
        legalName: { type: String, default: '' },
        shortName: { type: String, default: '' },
        inn: { type: String, nullable: true },
        assignedManagerId: { type: String, nullable: true },
        branchId: { type: String, nullable: true },
    },
});

const { schema, extra } = testSchemaOptions('order_view_counts');
let dataSource: DataSource;
let scope: AccessScope;
let list: OrderListService;
const ctx = {} as RequestContext;
const ORDERS = 3000;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestOrder, TestCustomer, TestTradingPoint, counterpartySchema],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE counterparty_team_member ("counterpartyId" varchar, "administratorId" varchar)`,
    );
    const realScope = new AccessScopeService({} as never, {} as never, {} as never);
    const visibility = new OrderVisibilityService(
        {} as unknown as ListQueryBuilder,
        {
            resolveOrderScope: async () => scope,
            applyOwnCounterpartyFilter: realScope.applyOwnCounterpartyFilter.bind(realScope),
            managerClause: realScope.managerClause.bind(realScope),
        } as unknown as AccessScopeService,
    );
    list = new OrderListService(
        { getRepository: () => dataSource.getRepository(TestOrder) } as never,
        visibility,
    );
    await dataSource.query(`INSERT INTO counterparty ("erpId", "assignedManagerId", "branchId")
        SELECT 'cp-' || i, (i % 20)::text, 'branch-' || (i % 4) FROM generate_series(1, 200) i`);
    await dataSource.query(`INSERT INTO trading_point ("servicingBranchId")
        SELECT CASE WHEN i % 3 = 0 THEN NULL ELSE 'branch-' || (i % 4) END FROM generate_series(1, 50) i`);
    await dataSource.query(`INSERT INTO "order" (code, state, "customFieldsReservationstate", "customFieldsErpstatus",
            "customFieldsCounterpartyid", "customFieldsTradingpointid")
        SELECT 'O' || i, (ARRAY['PaymentAuthorized','PaymentSettled','Shipped'])[i % 3 + 1],
            (ARRAY['AWAITING_CONFIRMATION','RESERVED'])[i % 2 + 1], (ARRAY['ACCEPTED','REJECTED','NEW','LOST'])[i % 4 + 1],
            (i % 200 + 1)::text, CASE WHEN i % 5 = 0 THEN (i % 50 + 1)::text WHEN i % 5 = 1 THEN 'x' END
        FROM generate_series(1, ${ORDERS}) i`);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

const CHIPS: OrderCountFilter[] = [
    { key: 'all' },
    { key: 'processing', filter: { state: { eq: 'PaymentAuthorized' } } },
    { key: 'awaiting-confirmation', filter: { reservationState: { eq: 'AWAITING_CONFIRMATION' } } },
    { key: 'rejected', filter: { erpStatus: { in: ['REJECTED', 'LOST'] } } },
    {
        key: 'combined',
        filter: { state: { eq: 'PaymentSettled' }, _and: [{ erpStatus: { eq: 'NEW' } }] },
    },
    { key: 'by-branch', filter: { branchId: { eq: 'branch-1' } } },
    { key: 'none', filter: { code: { eq: 'no-such-order' } } },
];

const scopes: Array<[string, AccessScope]> = [
    [
        'a department head with a team',
        {
            kind: 'department',
            branchId: 'branch-1',
            administratorId: '7',
            teamManagerIds: ['10', '11'],
        } as AccessScope,
    ],
    ['a manager of own clients', { kind: 'own', administratorId: '7' } as AccessScope],
    ['the company-wide scope', { kind: 'all' } as AccessScope],
];

describe('visible orders counts in one scan (real Postgres)', () => {
    it.each(scopes)('every count equals the scoped list total for %s', async (_name, value) => {
        scope = value;
        const counts = await list.countFilters(ctx, CHIPS);
        expect(counts.map(c => c.key)).toEqual(CHIPS.map(c => c.key));
        for (const chip of CHIPS) {
            const listed = await list.findVisible(ctx, {
                take: 0,
                filter: chip.filter ?? undefined,
            });
            expect(counts.find(c => c.key === chip.key)?.count, chip.key).toBe(listed.totalItems);
        }
    });

    it('counts only the scope: a department head sees fewer orders than the company', async () => {
        scope = scopes[2][1];
        const company = (await list.countFilters(ctx, CHIPS)).find(c => c.key === 'all')!.count;
        scope = scopes[0][1];
        const head = (await list.countFilters(ctx, CHIPS)).find(c => c.key === 'all')!.count;
        expect(company).toBe(ORDERS);
        expect(head).toBeGreaterThan(0);
        expect(head).toBeLessThan(company);
    });

    it('applies the manager, customer and search arguments to every count', async () => {
        scope = scopes[2][1];
        const byManager = await list.countFilters(ctx, CHIPS, '5');
        const listed = await list.findVisible(ctx, { take: 0 }, '5');
        expect(byManager.find(c => c.key === 'all')?.count).toBe(listed.totalItems);
        const searched = await list.countFilters(ctx, CHIPS, undefined, undefined, 'O17');
        expect(searched.find(c => c.key === 'all')?.count).toBe(
            (await list.findVisible(ctx, { take: 0 }, undefined, undefined, 'O17')).totalItems,
        );
    });

    it('answers no filters with no counts and refuses too many', async () => {
        scope = scopes[2][1];
        expect(await list.countFilters(ctx, [])).toEqual([]);
        const many = Array.from({ length: 21 }, (_, i) => ({ key: `k${i}` }));
        await expect(list.countFilters(ctx, many)).rejects.toThrow(/At most 20/);
    });

    it('drops a no-active-reserve order from processing and active counts, keeping it in all and findable', async () => {
        scope = scopes[2][1];
        const processing = (codes: string[]): OrderCountFilter => ({
            key: 'processing',
            filter: {
                state: { eq: 'PaymentAuthorized' },
                ...(codes.length ? { erpStatus: { notIn: codes } } : {}),
            },
        });
        const active = (codes: string[]): OrderCountFilter => ({
            key: 'active',
            filter: {
                state: { notIn: ['AddingItems', 'Draft', 'Cancelled', 'Delivered'] },
                erpStatus: { notIn: codes },
            },
        });
        await dataSource.query(`INSERT INTO "order" (code, state, "customFieldsErpstatus", "customFieldsCounterpartyid")
            VALUES ('NOCOHORT1', 'PaymentAuthorized', 'NO_ACTIVE_RESERVE', '1'),
                   ('NOSTATUS1', 'PaymentAuthorized', NULL, '1')`);
        const count = async (filter: OrderCountFilter): Promise<number> =>
            (await list.countFilters(ctx, [filter]))[0].count;

        const before = [await count(processing([])), await count(active([]))];
        const after = [
            await count(processing(['NO_ACTIVE_RESERVE'])),
            await count(active(['NO_ACTIVE_RESERVE'])),
        ];
        expect(after).toEqual([before[0] - 1, before[1] - 1]);
        expect(await count({ key: 'all' })).toBe(ORDERS + 2);
        const found = await list.findVisible(ctx, {
            take: 0,
            filter: { code: { eq: 'NOCOHORT1' } },
        });
        expect(found.totalItems).toBe(1);
        const byStatus = await list.findVisible(ctx, {
            take: 0,
            filter: { erpStatus: { in: ['NO_ACTIVE_RESERVE'] } },
        });
        expect(byStatus.totalItems).toBe(1);
    });
});
