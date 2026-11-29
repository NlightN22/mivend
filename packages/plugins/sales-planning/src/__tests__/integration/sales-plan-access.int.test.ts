import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { Department } from '@mivend/plugin-access-control';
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
import type { LineDraft } from '../../line-tree';
import { SalesPlanDepartmentsService } from '../../sales-plan-departments.service';
import { SalesPlanLifecycleService } from '../../sales-plan-lifecycle.service';
import { SalesPlanLineWriterService } from '../../sales-plan-line-writer.service';
import { SalesPlanLinesService } from '../../sales-plan-lines.service';
import { SalesPlanReadService } from '../../sales-plan-read.service';
import type { PlanScope } from '../../sales-plan-scope.service';
import { SalesPlanWriteService } from '../../sales-plan-write.service';
import { SalesPlanService } from '../../sales-plan.service';

// Real Postgres: who sees and changes which line is decided by SQL over the plan tree and by the plan lock.
let dataSource: DataSource;
let plans: SalesPlanService;
let lifecycle: SalesPlanLifecycleService;
let read: SalesPlanReadService;
let linesService: SalesPlanLinesService;
let writer: SalesPlanLineWriterService;
let write: SalesPlanWriteService;
let departments: SalesPlanDepartmentsService;
let scope: PlanScope;
let sequence = 0;
let visibleCustomers: string[] = [];
const published: unknown[] = [];

const { schema, extra } = testSchemaOptions('sales_plan_access');
const ctx = testRequestContext;
const ENTITIES = [SalesPlan, SalesPlanVersion, SalesPlanLine, SalesPlanMetric, Department];

const OWNER = '7';
const scopes = {
    manager: (): PlanScope => ({
        kind: 'own',
        administratorId: '9',
        callerErpId: 'mgr-1',
        readErpIds: new Set(['mgr-1']),
        departmentErpIds: null,
        rootDepartmentErpId: null,
    }),
    head: (): PlanScope => ({
        kind: 'department',
        administratorId: '8',
        callerErpId: 'head-1',
        readErpIds: new Set(['head-1']),
        departmentErpIds: ['dept-1', 'dept-sub'],
        rootDepartmentErpId: 'dept-1',
    }),
    owner: (): PlanScope => ({
        kind: 'department',
        administratorId: OWNER,
        callerErpId: 'boss',
        readErpIds: new Set(['boss']),
        departmentErpIds: ['dept-1', 'dept-sub'],
        rootDepartmentErpId: 'dept-1',
    }),
    parentHead: (): PlanScope => ({
        kind: 'department',
        administratorId: '5',
        callerErpId: 'boss-0',
        readErpIds: new Set(['boss-0']),
        departmentErpIds: ['dept-0', 'dept-1', 'dept-sub'],
        rootDepartmentErpId: 'dept-0',
    }),
    director: (): PlanScope => ({
        kind: 'all',
        administratorId: '1',
        callerErpId: 'director',
        readErpIds: new Set(['director']),
        departmentErpIds: null,
        rootDepartmentErpId: null,
    }),
    stranger: (): PlanScope => ({
        kind: 'own',
        administratorId: '99',
        callerErpId: 'mgr-99',
        readErpIds: new Set(['mgr-99']),
        departmentErpIds: null,
        rootDepartmentErpId: null,
    }),
};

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
    const scopeService = { resolve: async () => scope } as never;
    const names = {
        subjects: async () => new Map(),
        departments: async () => new Map(),
        administratorsById: async () => new Map(),
    } as never;
    plans = new SalesPlanService(connection, numbering as never);
    lifecycle = new SalesPlanLifecycleService(connection);
    read = new SalesPlanReadService(connection, scopeService, names);
    linesService = new SalesPlanLinesService(connection, scopeService, names, read);
    const counterparties = {
        visibleFilteredQb: async () => {
            let wanted: string[] = [];
            const qb = {
                andWhere: (_sql: string, params: { wanted: string[] }) => {
                    wanted = params.wanted;
                    return qb;
                },
                limit: () => qb,
                getMany: async () =>
                    wanted.filter(id => visibleCustomers.includes(id)).map(erpId => ({ erpId })),
            };
            return qb;
        },
    } as never;
    writer = new SalesPlanLineWriterService(connection, scopeService, read, counterparties);
    write = new SalesPlanWriteService(
        connection,
        plans,
        lifecycle,
        scopeService,
        read,
        { publish: async (event: unknown) => published.push(event) } as never,
        { getOwnDepartmentId: async () => 'dept-1' } as never,
    );
    departments = new SalesPlanDepartmentsService(connection, scopeService, read);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    published.length = 0;
    visibleCustomers = ['customer-1', 'customer-2', 'customer-3', 'customer-9'];
    scope = scopes.owner();
    await dataSource.query(
        'TRUNCATE sales_plan, sales_plan_version, sales_plan_line, sales_plan_metric, department RESTART IDENTITY',
    );
    await dataSource.query(
        `INSERT INTO sales_plan_metric (code, name, additive, "definitionVersion") VALUES ('turnover', 'Turnover', true, 1)`,
    );
    await dataSource.query(
        `INSERT INTO department ("erpId", name, "parentErpId", "isActive") VALUES
         ('dept-0', 'Parent', NULL, true), ('dept-1', 'Sales', 'dept-0', true),
         ('dept-sub', 'Sub', 'dept-1', true), ('dept-off', 'Off', NULL, false)`,
    );
});

const row = (
    key: string,
    parentKey: string | null,
    kind: LineDraft['kind'],
    amount: number,
): LineDraft => ({
    key,
    parentKey,
    kind,
    subjectId: key,
    metric: 'turnover',
    targetAmount: amount,
    proposalAmount: null,
    amount,
});

// dept-1 > head-1 > mgr-1 > customer-1 > brand-1, mgr-1's colleague mgr-2 > customer-2; dept-1 > head-2 > mgr-3 > customer-3
const tree = [
    row('dept-1', null, 'department', 1000),
    row('head-1', 'dept-1', 'head', 600),
    row('mgr-1', 'head-1', 'manager', 300),
    row('customer-1', 'mgr-1', 'customer', 200),
    row('brand-1', 'customer-1', 'brand', 100),
    row('mgr-2', 'head-1', 'manager', 300),
    row('customer-2', 'mgr-2', 'customer', 100),
    row('head-2', 'dept-1', 'head', 400),
    row('mgr-3', 'head-2', 'manager', 400),
    row('customer-3', 'mgr-3', 'customer', 100),
];

async function draft(department = 'dept-1'): Promise<{ planId: number; versionId: number }> {
    const { plan, version } = await plans.createPlan(ctx, {
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        departmentErpId: department,
        ownerAdministratorId: OWNER,
        basis: 'orders',
        createdByAdministratorId: OWNER,
    });
    await plans.saveLines(ctx, version.id as number, tree);
    return { planId: plan.id as number, versionId: version.id as number };
}

const idOf = async (subject: string): Promise<string> =>
    String(
        (
            await dataSource.query('SELECT id FROM sales_plan_line WHERE "subjectId" = $1', [
                subject,
            ])
        )[0].id,
    );
const amountOf = async (subject: string): Promise<number> =>
    Number(
        (
            await dataSource.query('SELECT amount FROM sales_plan_line WHERE "subjectId" = $1', [
                subject,
            ])
        )[0].amount,
    );
const seen = async (versionId: number, parent: number | null = null): Promise<string[]> =>
    (await linesService.lines(ctx, versionId, 'turnover', parent, {}, true)).map(l => l.subjectId);

describe('who sees the plan', () => {
    it('lists it for its owner, the head and manager inside it and the head above, never for a stranger', async () => {
        await draft();
        const count = async (s: PlanScope): Promise<number> => {
            scope = s;
            return (await read.list(ctx, {}, true)).totalItems;
        };
        expect(await count(scopes.owner())).toBe(1);
        expect(await count(scopes.head())).toBe(1);
        expect(await count(scopes.manager())).toBe(1);
        expect(await count(scopes.parentHead())).toBe(1);
        expect(await count(scopes.director())).toBe(1);
        expect(await count(scopes.stranger())).toBe(0);
    });

    it('answers a stranger as if the plan did not exist: no plan, no versions, no lines, no counts', async () => {
        const { planId, versionId } = await draft();
        scope = scopes.stranger();
        expect(await read.plan(ctx, planId, true)).toBeNull();
        expect(await read.versions(ctx, planId)).toEqual([]);
        expect(await seen(versionId)).toEqual([]);
        const counts = await read.statusCounts(ctx, {});
        expect(counts.every(c => c.count === 0)).toBe(true);
        await expect(
            writer.propose(ctx, versionId, [{ lineId: '1', proposalAmount: 1 }]),
        ).rejects.toThrow();
    });
});

describe('which lines each person sees', () => {
    it('a manager sees the own line as the root with customers and brands, not head, department or colleagues', async () => {
        const { versionId } = await draft();
        scope = scopes.manager();
        expect(await seen(versionId)).toEqual(['mgr-1']);
        expect(await seen(versionId, Number(await idOf('mgr-1')))).toEqual(['customer-1']);
        expect(await seen(versionId, Number(await idOf('head-1')))).toEqual([]);
        const all = (
            await linesService.lines(
                ctx,
                versionId,
                'turnover',
                Number(await idOf('customer-1')),
                {},
                true,
            )
        ).map(l => l.subjectId);
        expect(all).toEqual(['brand-1']);
    });

    it('a head sees the own head line and below, not a peer head or the department', async () => {
        const { versionId } = await draft();
        scope = scopes.head();
        expect(await seen(versionId)).toEqual(['head-1']);
        expect(await seen(versionId, Number(await idOf('head-1')))).toEqual(['mgr-1', 'mgr-2']);
        expect(await seen(versionId, Number(await idOf('head-2')))).toEqual([]);
    });

    it('the owner, the head of the parent department and the director see the whole plan', async () => {
        const { versionId } = await draft();
        for (const s of [scopes.owner(), scopes.parentHead(), scopes.director()]) {
            scope = s;
            expect(await seen(versionId)).toEqual(['dept-1']);
            expect(await seen(versionId, Number(await idOf('dept-1')))).toEqual([
                'head-1',
                'head-2',
            ]);
        }
    });

    it('pages after the level is cut and keeps the remainder inside the visible lines', async () => {
        const { versionId } = await draft();
        scope = scopes.head();
        const lines = await linesService.lines(
            ctx,
            versionId,
            'turnover',
            Number(await idOf('head-1')),
            { skip: 1, take: 1 },
            true,
        );
        expect(lines.map(l => l.subjectId)).toEqual(['mgr-2']);
        const [headLine] = await linesService.lines(ctx, versionId, 'turnover', null, {}, true);
        expect(headLine).toMatchObject({
            subjectId: 'head-1',
            allocated: 600,
            remainder: 0,
            editable: false,
            proposable: true,
        });
    });

    it('shows a revision diff only inside the visible lines', async () => {
        const { planId, versionId } = await draft();
        await lifecycle.cancelDraft(ctx, versionId);
        const second = await plans.revise(ctx, planId, null, OWNER);
        await dataSource.query(
            `UPDATE sales_plan_line SET amount = 350 WHERE "versionId" = $1 AND "subjectId" = 'mgr-2'`,
            [second.id],
        );
        scope = scopes.manager();
        expect(await linesService.versionDiff(ctx, versionId, second.id as number)).toEqual([]);
        scope = scopes.head();
        expect(
            (await linesService.versionDiff(ctx, versionId, second.id as number)).map(
                r => r.subjectId,
            ),
        ).toEqual(['mgr-2']);
    });
});

describe('what a manager may change', () => {
    it('edits customers and brands under the own line and proposes on the own line', async () => {
        const { versionId } = await draft();
        scope = scopes.manager();
        await writer.updateLines(ctx, versionId, [
            { lineId: await idOf('customer-1'), amount: 250 },
        ]);
        await writer.propose(ctx, versionId, [
            { lineId: await idOf('mgr-1'), proposalAmount: 320 },
        ]);
        expect(await amountOf('customer-1')).toBe(250);
    });

    it('cannot change the target of the own line, a colleague, the head or the department', async () => {
        const { versionId } = await draft();
        scope = scopes.manager();
        await expect(
            writer.updateLines(ctx, versionId, [{ lineId: await idOf('mgr-1'), amount: 999 }]),
        ).rejects.toThrow();
        for (const subject of ['mgr-2', 'head-1', 'dept-1']) {
            await expect(
                writer.updateLines(ctx, versionId, [{ lineId: await idOf(subject), amount: 1 }]),
            ).rejects.toThrow();
            await expect(
                writer.propose(ctx, versionId, [
                    { lineId: await idOf(subject), proposalAmount: 1 },
                ]),
            ).rejects.toThrow();
        }
        expect(await amountOf('mgr-1')).toBe(300);
    });

    it('creates, edits and deletes the own customer and brand lines in one step', async () => {
        const { versionId } = await draft();
        scope = scopes.manager();
        await writer.replaceUnder(ctx, versionId, Number(await idOf('mgr-1')), [
            { ...row('customer-9', null, 'customer', 150), parentKey: null },
            { ...row('brand-9', 'customer-9', 'brand', 50) },
        ]);
        expect(
            await seen(
                (await dataSource.query('SELECT id FROM sales_plan_version'))[0].id,
                Number(await idOf('mgr-1')),
            ),
        ).toEqual(['customer-9']);
        expect(await amountOf('brand-9')).toBe(50);
        expect(
            (
                await dataSource.query(
                    `SELECT 1 FROM sales_plan_line WHERE "subjectId" = 'customer-1'`,
                )
            ).length,
        ).toBe(0);
    });

    it('cannot plan for a customer the caller does not see, or put a wrong kind under the own line', async () => {
        const { versionId } = await draft();
        scope = scopes.manager();
        const under = Number(await idOf('mgr-1'));
        await expect(
            writer.replaceUnder(ctx, versionId, under, [row('customer-77', null, 'customer', 1)]),
        ).rejects.toThrow();
        await expect(
            writer.replaceUnder(ctx, versionId, under, [row('mgr-8', null, 'manager', 1)]),
        ).rejects.toThrow(/cannot sit under/);
        expect(await amountOf('customer-1')).toBe(200);
    });

    it('cannot replace lines under a colleague, the head or the department, nor save or submit the plan', async () => {
        const { versionId } = await draft();
        scope = scopes.manager();
        for (const subject of ['mgr-2', 'head-1', 'dept-1']) {
            await expect(
                writer.replaceUnder(ctx, versionId, Number(await idOf(subject)), []),
            ).rejects.toThrow();
        }
        await expect(write.saveLines(ctx, versionId, tree)).rejects.toThrow();
        await expect(write.submit(ctx, versionId)).rejects.toThrow();
        await expect(write.cancelDraft(ctx, versionId)).rejects.toThrow();
        await expect(
            write.create(ctx, {
                periodStart: new Date('2027-01-01'),
                periodEnd: new Date('2027-01-31'),
                basis: 'orders',
            }),
        ).rejects.toThrow();
    });
});

describe('what a head may change', () => {
    it('sets the targets of the own managers and plans below them, not the own head target', async () => {
        const { versionId } = await draft();
        scope = scopes.head();
        await writer.updateLines(ctx, versionId, [
            { lineId: await idOf('mgr-1'), amount: 280 },
            { lineId: await idOf('mgr-2'), amount: 320 },
        ]);
        await expect(
            writer.updateLines(ctx, versionId, [{ lineId: await idOf('head-1'), amount: 1 }]),
        ).rejects.toThrow();
        await writer.propose(ctx, versionId, [
            { lineId: await idOf('head-1'), proposalAmount: 650 },
        ]);
        await writer.replaceUnder(ctx, versionId, Number(await idOf('head-1')), [
            row('mgr-1', null, 'manager', 500),
        ]);
        expect(await amountOf('mgr-1')).toBe(500);
    });

    it('cannot touch a peer head, the department or the plan as a whole', async () => {
        const { versionId } = await draft();
        scope = scopes.head();
        for (const subject of ['head-2', 'mgr-3', 'dept-1']) {
            await expect(
                writer.updateLines(ctx, versionId, [{ lineId: await idOf(subject), amount: 1 }]),
            ).rejects.toThrow();
        }
        await expect(
            writer.replaceUnder(ctx, versionId, Number(await idOf('head-2')), []),
        ).rejects.toThrow();
        await expect(write.saveLines(ctx, versionId, tree)).rejects.toThrow();
        await expect(write.submit(ctx, versionId)).rejects.toThrow();
    });
});

describe('what the owner and the director may change', () => {
    it('the plan owner changes any line including the top one, saves and submits', async () => {
        const { versionId } = await draft();
        scope = scopes.owner();
        await writer.updateLines(ctx, versionId, [{ lineId: await idOf('dept-1'), amount: 1100 }]);
        await write.saveLines(ctx, versionId, tree);
        await write.submit(ctx, versionId);
        expect(published).toHaveLength(1);
    });

    it('the head of the parent department reads but changes nothing', async () => {
        const { versionId } = await draft();
        scope = scopes.parentHead();
        await expect(
            writer.updateLines(ctx, versionId, [{ lineId: await idOf('head-1'), amount: 1 }]),
        ).rejects.toThrow();
        await expect(write.submit(ctx, versionId)).rejects.toThrow();
    });

    it('the director changes and submits any plan', async () => {
        const { versionId } = await draft();
        scope = scopes.director();
        await writer.updateLines(ctx, versionId, [{ lineId: await idOf('mgr-3'), amount: 410 }]);
        await write.submit(ctx, versionId);
        expect(await amountOf('mgr-3')).toBe(410);
    });
});

describe('creating a plan', () => {
    const period = {
        periodStart: new Date('2027-01-01'),
        periodEnd: new Date('2027-01-31'),
        basis: 'orders' as const,
    };

    it('is open to a department head for the own department and below, in their name', async () => {
        scope = scopes.owner();
        const id = await write.create(ctx, period);
        const [plan] = await dataSource.query(
            'SELECT "departmentErpId", "ownerAdministratorId" FROM sales_plan WHERE id = $1',
            [id],
        );
        expect(plan).toEqual({ departmentErpId: 'dept-1', ownerAdministratorId: OWNER });
        await expect(
            write.create(ctx, { ...period, departmentErpId: 'dept-sub' }),
        ).resolves.toBeTruthy();
    });

    it('refuses a department outside the scope and a period that already has a plan', async () => {
        scope = scopes.owner();
        await expect(write.create(ctx, { ...period, departmentErpId: 'dept-0' })).rejects.toThrow();
        await write.create(ctx, period);
        await expect(write.create(ctx, period)).rejects.toThrow(/already has a plan/);
    });

    it('lets the director name any department and another owner', async () => {
        scope = scopes.director();
        const id = await write.create(ctx, {
            ...period,
            departmentErpId: 'dept-0',
            ownerAdministratorId: '55',
        });
        const [plan] = await dataSource.query(
            'SELECT "ownerAdministratorId" FROM sales_plan WHERE id = $1',
            [id],
        );
        expect(plan.ownerAdministratorId).toBe('55');
    });

    it('offers the departments of the subtree with the plan of the period, none to a manager', async () => {
        await draft();
        scope = scopes.owner();
        const list = await departments.creatable(
            ctx,
            new Date('2026-12-01'),
            new Date('2026-12-31'),
        );
        expect(list.map(d => d.erpId)).toEqual(['dept-1', 'dept-sub']);
        expect(list[0]).toMatchObject({ planExists: true, existingPlanId: '1' });
        expect(list[1]).toMatchObject({ planExists: false, existingPlanId: null });
        scope = scopes.director();
        expect(
            (await departments.creatable(ctx, new Date('2026-12-01'), new Date('2026-12-31'))).map(
                d => d.erpId,
            ),
        ).toEqual(['dept-0', 'dept-1', 'dept-sub']);
        scope = scopes.manager();
        expect(
            await departments.creatable(ctx, new Date('2026-12-01'), new Date('2026-12-31')),
        ).toEqual([]);
    });
});

describe('concurrent writers', () => {
    it('keeps the edits of a manager and of a head who change different lines of one plan at once', async () => {
        const { versionId } = await draft();
        const customer = await idOf('customer-1');
        const colleague = await idOf('mgr-2');
        scope = scopes.manager();
        const byManager = writer.updateLines(ctx, versionId, [{ lineId: customer, amount: 111 }]);
        scope = scopes.head();
        const byHead = writer.updateLines(ctx, versionId, [{ lineId: colleague, amount: 222 }]);
        await Promise.all([byManager, byHead]);
        expect(await amountOf('customer-1')).toBe(111);
        expect(await amountOf('mgr-2')).toBe(222);
    });
});
