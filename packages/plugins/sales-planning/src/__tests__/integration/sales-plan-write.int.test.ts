import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { SalesPlan } from '../../entities/sales-plan.entity';
import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlanMetric } from '../../entities/sales-plan-metric.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesPlanLifecycleService } from '../../sales-plan-lifecycle.service';
import type { PlanScope } from '../../sales-plan-scope.service';
import { SalesPlanWriteService } from '../../sales-plan-write.service';
import { SalesPlanService } from '../../sales-plan.service';

// Real Postgres: both write paths read the lines and write them back under the plan lock.
let dataSource: DataSource;
let write: SalesPlanWriteService;
let plans: SalesPlanService;
let scope: PlanScope;
let sequence = 0;

const { schema, extra } = testSchemaOptions('sales_plan_write');
const ctx = testRequestContext;
const ENTITIES = [SalesPlan, SalesPlanVersion, SalesPlanLine, SalesPlanMetric];
const published: unknown[] = [];

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    const connection = createTestConnection(dataSource);
    const numbering = { next: async () => `001${String(++sequence).padStart(7, '0')}` };
    plans = new SalesPlanService(connection, numbering as never);
    write = new SalesPlanWriteService(
        connection,
        plans,
        new SalesPlanLifecycleService(connection),
        { resolve: async () => scope } as never,
        { isVisible: async () => true } as never,
        { publish: async (event: unknown) => published.push(event) } as never,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    published.length = 0;
    scope = {
        kind: 'department',
        managerErpIds: new Set(),
        departmentErpIds: null,
        administratorId: '7',
    };
    await dataSource.query(
        'TRUNCATE sales_plan, sales_plan_version, sales_plan_line, sales_plan_metric RESTART IDENTITY',
    );
    await dataSource.query(
        `INSERT INTO sales_plan_metric (code, name, additive, "definitionVersion") VALUES ('turnover', 'Turnover', true, 1)`,
    );
});

const tree = [
    {
        key: 'dept',
        parentKey: null,
        kind: 'department' as const,
        subjectId: 'dept-1',
        metric: 'turnover',
        targetAmount: 1000,
        proposalAmount: null,
        amount: 1000,
    },
    {
        key: 'head',
        parentKey: 'dept',
        kind: 'head' as const,
        subjectId: 'head-1',
        metric: 'turnover',
        targetAmount: 900,
        proposalAmount: null,
        amount: 900,
    },
    {
        key: 'm1',
        parentKey: 'head',
        kind: 'manager' as const,
        subjectId: 'mgr-1',
        metric: 'turnover',
        targetAmount: 500,
        proposalAmount: null,
        amount: 500,
    },
    {
        key: 'm2',
        parentKey: 'head',
        kind: 'manager' as const,
        subjectId: 'mgr-2',
        metric: 'turnover',
        targetAmount: 400,
        proposalAmount: null,
        amount: 400,
    },
];

async function draft(): Promise<{ versionId: number; lineIds: Record<string, string> }> {
    const { version } = await plans.createPlan(ctx, {
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        departmentErpId: 'dept-1',
        ownerAdministratorId: '7',
        basis: 'orders',
        createdByAdministratorId: '7',
    });
    await plans.saveLines(ctx, version.id as number, tree);
    const rows: Array<{ id: number; subjectId: string }> = await dataSource.query(
        'SELECT id, "subjectId" FROM sales_plan_line ORDER BY id',
    );
    return {
        versionId: version.id as number,
        lineIds: Object.fromEntries(rows.map(r => [r.subjectId, String(r.id)])),
    };
}

const amounts = async (): Promise<Record<string, { amount: number; proposal: number | null }>> => {
    const rows: Array<{ subjectId: string; amount: string; proposalAmount: string | null }> =
        await dataSource.query('SELECT "subjectId", amount, "proposalAmount" FROM sales_plan_line');
    return Object.fromEntries(
        rows.map(r => [
            r.subjectId,
            {
                amount: Number(r.amount),
                proposal: r.proposalAmount === null ? null : Number(r.proposalAmount),
            },
        ]),
    );
};

describe('single-cell edits', () => {
    it('changes only the named amounts and keeps the rest of the tree', async () => {
        const { versionId, lineIds } = await draft();
        await write.updateLines(ctx, versionId, [
            { lineId: lineIds['mgr-1'], amount: 450, targetAmount: 450 },
        ]);
        expect((await amounts())['mgr-1'].amount).toBe(450);
        expect((await amounts())['mgr-2'].amount).toBe(400);
    });

    it('refuses an edit of a submitted version and an unknown line', async () => {
        const { versionId, lineIds } = await draft();
        await expect(
            write.updateLines(ctx, versionId, [{ lineId: '99999', amount: 1 }]),
        ).rejects.toThrow();
        await write.submit(ctx, versionId);
        await expect(
            write.updateLines(ctx, versionId, [{ lineId: lineIds['mgr-1'], amount: 1 }]),
        ).rejects.toThrow(/draft/);
        expect(published).toHaveLength(1);
    });

    it('does not lose either edit when two writers change different lines at once', async () => {
        const { versionId, lineIds } = await draft();
        await Promise.all([
            write.updateLines(ctx, versionId, [{ lineId: lineIds['mgr-1'], amount: 111 }]),
            write.updateLines(ctx, versionId, [{ lineId: lineIds['mgr-2'], amount: 222 }]),
        ]);
        const result = await amounts();
        expect(result['mgr-1'].amount).toBe(111);
        expect(result['mgr-2'].amount).toBe(222);
    });
});

describe('proposals', () => {
    it('lets a manager propose only on the own subtree, never on a line of a colleague', async () => {
        const { versionId, lineIds } = await draft();
        scope = {
            kind: 'own',
            managerErpIds: new Set(['mgr-1']),
            departmentErpIds: null,
            administratorId: '9',
        };
        await write.propose(ctx, versionId, [{ lineId: lineIds['mgr-1'], proposalAmount: 520 }]);
        await expect(
            write.propose(ctx, versionId, [{ lineId: lineIds['mgr-2'], proposalAmount: 1 }]),
        ).rejects.toThrow();
        const result = await amounts();
        expect(result['mgr-1']).toEqual({ amount: 500, proposal: 520 });
        expect(result['mgr-2'].proposal).toBeNull();
    });

    it('refuses a manager the whole-plan writes', async () => {
        const { versionId } = await draft();
        scope = {
            kind: 'own',
            managerErpIds: new Set(['mgr-1']),
            departmentErpIds: null,
            administratorId: '9',
        };
        await expect(write.saveLines(ctx, versionId, tree)).rejects.toThrow();
        await expect(write.submit(ctx, versionId)).rejects.toThrow();
        await expect(write.cancelDraft(ctx, versionId)).rejects.toThrow();
    });

    it('keeps a proposal and an edit of the same version when they run together', async () => {
        const { versionId, lineIds } = await draft();
        await Promise.all([
            write.propose(ctx, versionId, [{ lineId: lineIds['mgr-1'], proposalAmount: 700 }]),
            write.updateLines(ctx, versionId, [{ lineId: lineIds['mgr-2'], amount: 333 }]),
        ]);
        const result = await amounts();
        expect(result['mgr-1'].proposal).toBe(700);
        expect(result['mgr-2'].amount).toBe(333);
    });
});
