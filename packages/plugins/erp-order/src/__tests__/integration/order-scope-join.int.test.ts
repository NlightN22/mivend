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

import { OrderListService } from '../../order-list.service';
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

const { schema, extra } = testSchemaOptions('order_scope_join');
let dataSource: DataSource;
let scope: AccessScope;
let visibility: OrderVisibilityService;
let list: OrderListService;
const ctx = {} as RequestContext;
const ORDERS = 100000;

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
    visibility = new OrderVisibilityService(
        {
            build: () => dataSource.getRepository(TestOrder).createQueryBuilder('order'),
        } as unknown as ListQueryBuilder,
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
        SELECT 'cp-' || i, (i % 50)::text, CASE WHEN i % 9 = 0 THEN NULL ELSE 'branch-' || (i % 4) END
        FROM generate_series(1, 2000) i`);
    await dataSource.query(`INSERT INTO trading_point ("servicingBranchId")
        SELECT CASE WHEN i % 5 = 0 THEN NULL ELSE 'branch-' || (i % 4) END FROM generate_series(1, 500) i`);
    await dataSource.query(`INSERT INTO "order" (code, "customFieldsCounterpartyid", "customFieldsTradingpointid")
        SELECT 'O' || i, ((i * 7) % 2000 + 1)::text,
            CASE i % 8 WHEN 0 THEN (i % 500 + 1)::text WHEN 1 THEN (i % 500 + 1)::text
                WHEN 2 THEN '9999999' WHEN 3 THEN 'x' WHEN 4 THEN '0007' ELSE NULL END
        FROM generate_series(1, ${ORDERS}) i`);
    await dataSource.query('ANALYZE "order"; ANALYZE counterparty; ANALYZE trading_point');
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

// The pre-join predicate, verbatim: a correlated trading point subplan per order.
const OLD_BRANCH = `COALESCE((SELECT tp."servicingBranchId" FROM trading_point tp WHERE tp.id = CASE WHEN o."customFieldsTradingpointid" ~ '^[1-9][0-9]{0,8}$' THEN o."customFieldsTradingpointid"::int END), cp."branchId")`;
const OLD_FROM = `FROM "order" o LEFT JOIN counterparty cp ON cp.id = CASE WHEN o."customFieldsCounterpartyid" ~ '^[1-9][0-9]{0,8}$' THEN o."customFieldsCounterpartyid"::int END`;

const oldIds = async (where: string, params: unknown[]): Promise<string[]> => {
    const rows: Array<{ id: number }> = await dataSource.query(
        `SELECT o.id ${OLD_FROM} WHERE ${where} ORDER BY o.id`,
        params,
    );
    return rows.map(r => String(r.id));
};

const newIds = async (withTeam = true): Promise<string[]> => {
    const qb = withTeam
        ? await visibility.buildReadableOrdersQuery(ctx)
        : await visibility.buildVisibleOrdersQuery(ctx);
    const rows = await qb
        .select('"order"."id"', 'id')
        .orderBy('"order"."id"')
        .getRawMany<{ id: number }>();
    return rows.map(r => String(r.id));
};

describe('order scope joins the trading point instead of a per-order subplan (real Postgres)', () => {
    it('a department head with a team sees exactly what the old predicate saw', async () => {
        scope = {
            kind: 'department',
            branchId: 'branch-1',
            administratorId: '7',
            teamManagerIds: ['10', '11', '12'],
        } as AccessScope;
        const expected = await oldIds(
            `(${OLD_BRANCH} = $1 OR cp."assignedManagerId" IN ('7') OR cp."assignedManagerId" = ANY($2))`,
            ['branch-1', ['10', '11', '12']],
        );
        const actual = await newIds();
        expect(actual).toEqual(expected);
        expect(actual.length).toBeGreaterThan(1000);
        expect(actual.length).toBeLessThan(ORDERS / 2);
    });

    it('the lookup before a write ignores the team: branch and own clients only (#522)', async () => {
        scope = {
            kind: 'department',
            branchId: 'branch-1',
            administratorId: '7',
            teamManagerIds: ['10', '11', '12'],
        } as AccessScope;
        const withoutTeam = await oldIds(
            `(${OLD_BRANCH} = $1 OR cp."assignedManagerId" IN ('7'))`,
            ['branch-1'],
        );
        expect(await newIds(false)).toEqual(withoutTeam);
        expect((await newIds(true)).length).toBeGreaterThan(withoutTeam.length);
    });

    it('visibleIds: the default lookup hides a subordinate order, the read form shows it (#522)', async () => {
        scope = {
            kind: 'department',
            branchId: 'branch-1',
            administratorId: '7',
            teamManagerIds: ['10', '11', '12'],
        } as AccessScope;
        const branchOnly = new Set(await newIds(false));
        const teamOnly = (await newIds(true)).filter(id => !branchOnly.has(id));
        expect(teamOnly.length).toBeGreaterThan(0);
        const asked = teamOnly.slice(0, 5);
        expect((await visibility.visibleIds(ctx, asked)).size).toBe(0);
        expect((await visibility.readableIds(ctx, asked)).size).toBe(asked.length);
    });

    it('a department scope without managers uses the branch alone, hiding unresolved branches', async () => {
        scope = { kind: 'department', branchId: 'branch-2' } as AccessScope;
        expect(await newIds()).toEqual(await oldIds(`${OLD_BRANCH} = $1`, ['branch-2']));
    });

    it('a manager of own clients and scope all are unchanged', async () => {
        scope = { kind: 'own', administratorId: '7' } as AccessScope;
        const own = await oldIds(`cp."assignedManagerId" = $1`, ['7']);
        expect((await newIds()).filter(id => own.includes(id))).toEqual(own);
        scope = { kind: 'all' } as AccessScope;
        expect(await newIds()).toHaveLength(ORDERS);
    });

    it('the branchId list filter counts like the old expression, for every branch', async () => {
        scope = { kind: 'all' } as AccessScope;
        for (const branch of ['branch-0', 'branch-1', 'branch-2', 'branch-3']) {
            const page = await list.findVisible(ctx, {
                take: 0,
                filter: { branchId: { eq: branch } },
            });
            expect(page.totalItems).toBe((await oldIds(`${OLD_BRANCH} = $1`, [branch])).length);
            expect(page.totalItems).toBeGreaterThan(0);
        }
    });

    it('plans no per-order subplan for the department head count and list', async () => {
        scope = {
            kind: 'department',
            branchId: 'branch-1',
            administratorId: '7',
            teamManagerIds: ['10', '11'],
        } as AccessScope;
        const qb = await visibility.buildVisibleOrdersQuery(ctx);
        const [sql, params] = qb.clone().select('COUNT(*)', 'total').getQueryAndParameters();
        const plan: Array<{ 'QUERY PLAN': unknown }> = await dataSource.query(
            `EXPLAIN (FORMAT JSON) ${sql}`,
            params,
        );
        const text = JSON.stringify(plan);
        expect(text).not.toMatch(/SubPlan|Subplan Name/i);
        expect(text).toContain('"Relation Name":"trading_point"');
    });
});
