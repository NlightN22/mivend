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
import type { SelectQueryBuilder } from 'typeorm';
import { AccessScopeService } from '@mivend/plugin-access-control';
import type { AccessScope } from '@mivend/plugin-access-control';
import { Counterparty } from '@mivend/plugin-counterparty';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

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

const { schema, extra } = testSchemaOptions('order_visible_ids_among');
let dataSource: DataSource;
let scope: AccessScope;
let service: OrderVisibilityService;
let lastQb: SelectQueryBuilder<object> | null = null;
const ctx = {} as RequestContext;
const BIG = 100000;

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
    service = new OrderVisibilityService(
        {
            build: () => {
                lastQb = dataSource.getRepository(TestOrder).createQueryBuilder('order');
                return lastQb;
            },
        } as unknown as ListQueryBuilder,
        {
            resolveOrderScope: async () => scope,
            applyOwnCounterpartyFilter: realScope.applyOwnCounterpartyFilter.bind(realScope),
            managerClause: realScope.managerClause.bind(realScope),
        } as unknown as AccessScopeService,
    );
    await dataSource.query(`INSERT INTO counterparty ("erpId", "assignedManagerId", "branchId")
        SELECT 'cp-' || i, (i % 50)::text, 'branch-' || (i % 4) FROM generate_series(1, 2000) i`);
    await dataSource.query(`INSERT INTO trading_point ("servicingBranchId") VALUES ('branch-1')`);
    await dataSource.query(`INSERT INTO "order" (code, "customFieldsCounterpartyid", "customFieldsTradingpointid")
        SELECT 'O' || i, ((i * 7) % 2000 + 1)::text, CASE WHEN i % 10 = 0 THEN '1' END
        FROM generate_series(1, ${BIG}) i`);
    await dataSource.query(`CREATE TABLE note (id serial PRIMARY KEY, "orderId" varchar)`);
    await dataSource.query(`INSERT INTO note ("orderId")
        SELECT i::text FROM generate_series(1, 300) i
        UNION ALL SELECT x FROM unnest(ARRAY['99999', '100001', 'x', '0001', '']) x
        UNION ALL SELECT NULL`);
    await dataSource.query('ANALYZE "order"; ANALYZE counterparty');
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

const candidates = [
    ...Array.from({ length: 300 }, (_, i) => String(i + 1)),
    '99999',
    '100000',
    '100001',
];

describe('visibleIdsAmong (real Postgres)', () => {
    const scopes: Array<[string, AccessScope]> = [
        [
            'a department head with a team',
            {
                kind: 'department',
                branchId: 'branch-1',
                administratorId: '7',
                teamManagerIds: ['10', '11', '12'],
            } as AccessScope,
        ],
        ['a manager of own clients', { kind: 'own', administratorId: '7' } as AccessScope],
    ];

    it.each(scopes)('sees exactly what the scoped list sees for %s', async (_name, value) => {
        scope = value;
        const among = await service.visibleIdsAmong(ctx, candidates);
        const viaList = (await service.visibleIds(ctx, candidates)) as Set<string>;
        expect([...(among ?? [])].sort()).toEqual([...viaList].sort());
        expect(among?.size).toBeGreaterThan(0);
        expect(among?.size).toBeLessThan(candidates.length);
    });

    it('returns null for the company-wide scope and an empty set for no candidates', async () => {
        scope = { kind: 'all' } as AccessScope;
        expect(await service.visibleIdsAmong(ctx, candidates)).toBeNull();
        scope = { kind: 'own', administratorId: '7' } as AccessScope;
        expect(await service.visibleIdsAmong(ctx, [])).toEqual(new Set());
    });

    it('ignores ids that are not plain order ids', async () => {
        scope = { kind: 'department', branchId: 'branch-1' } as AccessScope;
        expect(await service.visibleIdsAmong(ctx, ['x', '0001', '99999999999999'])).toEqual(
            new Set(),
        );
    });

    it('checks only the candidates: no scan of the order table with many orders', async () => {
        scope = {
            kind: 'department',
            branchId: 'branch-1',
            administratorId: '7',
            teamManagerIds: ['10', '11'],
        } as AccessScope;
        await service.visibleIdsAmong(ctx, candidates);
        const [sql, params] = (lastQb as SelectQueryBuilder<object>).getQueryAndParameters();
        const plan: Array<{ 'QUERY PLAN': unknown }> = await dataSource.query(
            `EXPLAIN (FORMAT JSON) ${sql}`,
            params,
        );
        const text = JSON.stringify(plan);
        expect(text).not.toMatch(
            /"Node Type":"(Parallel )?Seq Scan","[^}]*"Relation Name":"order"/,
        );
        expect(text).toContain('"Index Name"');
    });
});

describe('visibleOrderPredicate (real Postgres)', () => {
    const noteIdsWhere = async (
        sql: string,
        params: Record<string, unknown>,
    ): Promise<string[]> => {
        const rows = await dataSource
            .createQueryBuilder()
            .select('n."orderId"', 'orderId')
            .from('note', 'n')
            .where(`n."orderId" IS NOT NULL AND ${sql}`, params)
            .getRawMany<{ orderId: string }>();
        return rows.map(row => row.orderId).sort();
    };

    it('keeps exactly the rows whose order the scoped list sees, never a malformed id', async () => {
        scope = {
            kind: 'department',
            branchId: 'branch-1',
            administratorId: '7',
            teamManagerIds: ['10', '11', '12'],
        } as AccessScope;
        const predicate = await service.visibleOrderPredicate(ctx, 'n."orderId"');
        const viaList = (await service.visibleIds(ctx, candidates)) as Set<string>;
        const kept = await noteIdsWhere(predicate!.sql, predicate!.params);
        expect(kept).toEqual([...viaList].filter(id => Number(id) <= 300 || id === '99999').sort());
        expect(kept.length).toBeGreaterThan(0);
        expect(kept).not.toContain('x');
    });

    it('is null for the company-wide scope', async () => {
        scope = { kind: 'all' } as AccessScope;
        expect(await service.visibleOrderPredicate(ctx, 'n."orderId"')).toBeNull();
    });
});
