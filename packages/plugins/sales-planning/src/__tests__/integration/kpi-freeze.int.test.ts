import { PLANNING_MODEL_ENTITIES } from '../../entities/planning-model-entities';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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

import { SalesPlanCancellation } from '../../entities/sales-plan-cancellation.entity';
import { SalesPlanRangeDismissal } from '../../entities/sales-plan-range-dismissal.entity';
import { SalesPlan } from '../../entities/sales-plan.entity';
import { SalesPlanAllocation } from '../../entities/sales-plan-allocation.entity';
import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlanMetric } from '../../entities/sales-plan-metric.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesSliceSet } from '../../entities/sales-slice-set.entity';
import { SalesSliceSetApproval } from '../../entities/sales-slice-set-approval.entity';
import { SalesSliceSetMember } from '../../entities/sales-slice-set-member.entity';
import { SalesSliceSetRule } from '../../entities/sales-slice-set-rule.entity';
import { SalesPlanKpiFreezeService } from '../../sales-plan-kpi-freeze.service';
import { SalesPlanKpiService } from '../../sales-plan-kpi.service';
import { SalesPlanService } from '../../sales-plan.service';
import { SliceMemberService } from '../../slice-member.service';
import { SliceSetService } from '../../slice-set.service';
import { SliceSubjectSourcesService } from '../../slice-subject-sources.service';

// Real Postgres: the slice members, their dates and the frozen snapshot of a plan version.
let dataSource: DataSource;
let sets: SliceSetService;
let members: SliceMemberService;
let kpis: SalesPlanKpiService;
let plans: SalesPlanService;
let sequence = 0;

const { schema, extra } = testSchemaOptions('sales_plan_kpis');
const ctx = testRequestContext;
const ENTITIES = [
    SalesPlanCancellation,
    SalesPlanRangeDismissal,
    SalesPlan,
    ...PLANNING_MODEL_ENTITIES,
    SalesPlanVersion,
    SalesPlanLine,
    SalesPlanAllocation,
    SalesPlanMetric,
    SalesSliceSet,
    SalesSliceSetApproval,
    SalesSliceSetMember,
    SalesSliceSetRule,
];
const d = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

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
    await dataSource.query(
        `CREATE TABLE manufacturer ("externalId" varchar, name varchar, "isActive" boolean)`,
    );
    const connection = createTestConnection(dataSource);
    const sources = new SliceSubjectSourcesService(connection);
    sets = new SliceSetService(connection);
    members = new SliceMemberService(connection, sources);
    kpis = new SalesPlanKpiService(connection);
    const numbering = { next: async () => `001${String(++sequence).padStart(7, '0')}` };
    plans = new SalesPlanService(
        connection,
        numbering as never,
        new SalesPlanKpiFreezeService(connection),
        {} as never,
        {} as never,
    );
});

afterEach(() => vi.useRealTimers());

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
    await dataSource.query(
        'TRUNCATE sales_plan, sales_plan_version, sales_plan_line, sales_plan_allocation, sales_plan_metric, sales_slice_set, sales_slice_set_member, sales_slice_set_rule, manufacturer RESTART IDENTITY',
    );
    await dataSource.query(
        `INSERT INTO manufacturer ("externalId", name, "isActive") VALUES
         ('brand-a', 'Alpha', true), ('brand-b', 'Beta', true), ('brand-c', 'Gamma', true), ('brand-off', 'Off', false)`,
    );
});

const approveSet = (id: string): Promise<unknown> =>
    dataSource.query(`UPDATE sales_slice_set SET status = 'approved' WHERE id = $1`, [id]);

async function focusKpi(): Promise<{ setId: number }> {
    const set = await sets.create(ctx, { code: 'focus', name: 'Focus brands', dimension: 'brand' });
    await approveSet(set.id);
    await kpis.create(ctx, {
        code: 'focus-turnover',
        name: 'Focus turnover',
        additive: true,
        factSource: 'turnover',
        filters: [{ setCode: 'focus' }],
    });
    return { setId: Number(set.id) };
}

const createPlan = (
    kpiCodes: string[],
    periodStart: string,
    periodEnd: string,
    department = 'dept-1',
): ReturnType<SalesPlanService['createPlan']> =>
    plans.createPlan(ctx, {
        periodStart,
        periodEnd,
        departmentErpId: department,
        ownerAdministratorId: '7',
        basis: 'orders',
        kpiCodes,
        createdByAdministratorId: '7',
    });

const createApprovedPlan = async (
    ...args: Parameters<typeof createPlan>
): ReturnType<typeof createPlan> => {
    await dataSource.query(`UPDATE sales_slice_set SET status = 'approved'`);
    return createPlan(...args);
};

describe('slice sets', () => {
    it('creates a set, adds members for whole months with their names, and lists them paged and searched', async () => {
        const { setId } = await focusKpi();
        await members.addMembers(ctx, setId, [
            { subjectId: 'brand-a', validFrom: d('2026-12-01'), validTo: d('2026-12-31') },
            { subjectId: 'brand-b', validFrom: d('2026-12-01') },
        ]);
        const page = await members.members(ctx, setId, { take: 1, skip: 0 });
        expect(page.totalItems).toBe(2);
        expect(page.items).toHaveLength(1);
        const found = await members.members(ctx, setId, { search: 'alp' });
        expect(found.items.map(m => [m.subjectId, m.subjectName])).toEqual([['brand-a', 'Alpha']]);
        const asOf = await members.members(ctx, setId, { asOf: d('2027-02-10') });
        expect(asOf.items.map(m => m.subjectId)).toEqual(['brand-b']);
        const listed = await sets.list(ctx, { search: 'focus' });
        expect(listed.items[0]).toMatchObject({ code: 'focus', dimension: 'brand' });
    });

    it('refuses a member that splits a month, an unknown subject and an overlap with the same member', async () => {
        const { setId } = await focusKpi();
        await expect(
            members.addMembers(ctx, setId, [{ subjectId: 'brand-a', validFrom: d('2026-12-15') }]),
        ).rejects.toThrow(/first day of a month/);
        await expect(
            members.addMembers(ctx, setId, [
                { subjectId: 'brand-a', validFrom: d('2026-12-01'), validTo: d('2026-12-30') },
            ]),
        ).rejects.toThrow(/last day of one/);
        await expect(
            members.addMembers(ctx, setId, [{ subjectId: 'nobody', validFrom: d('2026-12-01') }]),
        ).rejects.toThrow(/Unknown brand/);
        await members.addMembers(ctx, setId, [
            { subjectId: 'brand-a', validFrom: d('2026-12-01'), validTo: d('2026-12-31') },
        ]);
        await expect(
            members.addMembers(ctx, setId, [{ subjectId: 'brand-a', validFrom: d('2026-12-01') }]),
        ).rejects.toThrow(/already a member/);
        await members.addMembers(ctx, setId, [
            { subjectId: 'brand-a', validFrom: d('2027-02-01') },
        ]);
    });

    it('never rewrites history: an end in a past month is refused, the end of the current month is allowed', async () => {
        const { setId } = await focusKpi();
        const [a] = await members.addMembers(ctx, setId, [
            { subjectId: 'brand-a', validFrom: d('2020-01-01') },
        ]);
        await expect(members.endMember(ctx, Number(a.id), d('2020-06-30'))).rejects.toThrow(
            /before the end of the current month/,
        );
        await expect(members.endMember(ctx, Number(a.id), d('2026-06-15'))).rejects.toThrow(
            /last day of a month/,
        );
        const now = new Date();
        const endOfThisMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0));
        const ended = await members.endMember(ctx, Number(a.id), endOfThisMonth);
        expect(ended.validTo?.toISOString().slice(0, 10)).toBe(
            endOfThisMonth.toISOString().slice(0, 10),
        );
        await expect(members.endMember(ctx, Number(a.id), endOfThisMonth)).rejects.toThrow(
            /earlier/,
        );
    });

    it('ends a member that starts in the future at a month end, and removes only a member that has not started', async () => {
        const { setId } = await focusKpi();
        const [started] = await members.addMembers(ctx, setId, [
            { subjectId: 'brand-a', validFrom: d('2020-01-01') },
        ]);
        await expect(members.removeMember(ctx, Number(started.id))).rejects.toThrow(
            /ended, not removed/,
        );
        const [future] = await members.addMembers(ctx, setId, [
            { subjectId: 'brand-b', validFrom: d('2099-01-01') },
        ]);
        const ended = await members.endMember(ctx, Number(future.id), d('2099-03-31'));
        expect(ended.validTo?.toISOString().slice(0, 10)).toBe('2099-03-31');
        await expect(members.removeMember(ctx, Number(future.id))).resolves.toBe(true);
    });

    it('two writers adding the same member at once leave exactly one', async () => {
        const { setId } = await focusKpi();
        const add = (): Promise<unknown> =>
            members.addMembers(ctx, setId, [{ subjectId: 'brand-a', validFrom: d('2026-12-01') }]);
        const results = await Promise.allSettled([add(), add()]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect((await members.members(ctx, setId, {})).totalItems).toBe(1);
    });
});

describe('slice set approval gate', () => {
    it('refuses a draft set as a KPI filter and a plan whose set went back to draft', async () => {
        const draft = await sets.create(ctx, {
            code: 'draft-set',
            name: 'Draft',
            dimension: 'brand',
        });
        const input = {
            code: 'k-draft',
            name: 'K',
            additive: true,
            factSource: 'turnover',
            filters: [{ setCode: 'draft-set' }],
        };
        await expect(kpis.create(ctx, input)).rejects.toThrow('awaiting approval');
        await approveSet(draft.id);
        await kpis.create(ctx, input);
        await dataSource.query(`UPDATE sales_slice_set SET status = 'draft' WHERE id = $1`, [
            draft.id,
        ]);
        await expect(createPlan(['k-draft'], '2026-12-01', '2026-12-31')).rejects.toThrow(
            'awaiting approval',
        );
    });
});

describe('KPI definitions', () => {
    it('keeps one set per dimension, money only, and bumps the version on every edit', async () => {
        await focusKpi();
        const second = await sets.create(ctx, {
            code: 'second',
            name: 'Second brands',
            dimension: 'brand',
        });
        await approveSet(second.id);
        await expect(
            kpis.create(ctx, {
                code: 'two-brands',
                name: 'Two',
                additive: true,
                factSource: 'turnover',
                filters: [{ setCode: 'focus' }, { setCode: 'second' }],
            }),
        ).rejects.toThrow(/One slice set per dimension/);
        await expect(
            kpis.create(ctx, { code: 'pieces', name: 'Pieces', additive: true, unit: 'pieces' }),
        ).rejects.toThrow(/Unknown KPI unit/);
        const edited = await kpis.update(ctx, 'focus-turnover', {
            code: 'focus-turnover',
            name: 'Focus turnover renamed',
            additive: true,
            factSource: 'turnover',
            filters: [{ setCode: 'focus' }],
        });
        expect(edited).toMatchObject({
            name: 'Focus turnover renamed',
            definitionVersion: 2,
            factAvailable: true,
            timeSemantics: 'business_date',
            attributionPolicy: 'primary_owner_by_date',
            supportedDimensions: ['partner', 'territory', 'manager'],
        });
        const narrowed = await kpis.update(ctx, 'focus-turnover', {
            code: 'focus-turnover',
            name: 'Focus turnover renamed',
            additive: true,
            factSource: 'turnover',
            filters: [{ setCode: 'focus' }],
            supportedDimensions: ['partner'],
        });
        expect(narrowed).toMatchObject({ definitionVersion: 3, supportedDimensions: ['partner'] });
        await expect(
            kpis.update(ctx, 'focus-turnover', {
                name: 'x',
                additive: true,
                factSource: 'turnover',
                supportedDimensions: ['brand'],
            }),
        ).rejects.toThrow(/Unknown KPI dimension/);
        for (const factSource of [null, undefined, '', '  ']) {
            await expect(
                kpis.update(ctx, 'focus-turnover', { name: 'x', additive: true, factSource }),
            ).rejects.toMatchObject({ extensions: { code: 'KPI_FACT_SOURCE_REQUIRED' } });
        }
        await expect(
            kpis.update(ctx, 'focus-turnover', { name: 'x', additive: true, factSource: 'magic' }),
        ).rejects.toMatchObject({ extensions: { code: 'KPI_FACT_SOURCE_UNSUPPORTED' } });
        expect((await kpis.list(ctx, {})).find(k => k.code === 'focus-turnover')).toMatchObject({
            definitionVersion: 3,
            factSource: 'turnover',
        });
        expect((await kpis.setActive(ctx, 'focus-turnover', false)).definitionVersion).toBe(4);
        expect((await kpis.list(ctx, {})).map(k => k.code)).not.toContain('focus-turnover');
        expect((await kpis.list(ctx, { includeInactive: true })).map(k => k.code)).toContain(
            'focus-turnover',
        );
    });
});

describe('freezing KPIs into a plan', () => {
    it('freezes the members of each month of the plan period: a month sees its own rotation, a year keeps them apart', async () => {
        const { setId } = await focusKpi();
        await members.addMembers(ctx, setId, [
            { subjectId: 'brand-a', validFrom: d('2026-12-01'), validTo: d('2026-12-31') },
            { subjectId: 'brand-b', validFrom: d('2027-01-01'), validTo: d('2027-01-31') },
            { subjectId: 'brand-a', validFrom: d('2027-02-01') },
        ]);
        const frozen = async (from: string, to: string, dept: string): Promise<string[][]> =>
            (
                (await createApprovedPlan(['focus-turnover'], from, to, dept)).version.snapshot
                    ?.sets['focus'].runs ?? []
            ).map(run => run.members);
        expect(await frozen('2026-12-01', '2026-12-31', 'd-dec')).toEqual([['brand-a']]);
        expect(await frozen('2027-01-01', '2027-01-31', 'd-jan')).toEqual([['brand-b']]);
        expect(await frozen('2027-02-01', '2027-02-28', 'd-feb')).toEqual([['brand-a']]);
        expect(await frozen('2026-12-01', '2027-02-28', 'd-year')).toEqual([
            ['brand-a'],
            ['brand-b'],
            ['brand-a'],
        ]);
    });

    it('stores each set once under the snapshot, whatever number of KPIs share it', async () => {
        const { setId } = await focusKpi();
        await members.addMembers(ctx, setId, [
            { subjectId: 'brand-a', validFrom: d('2026-01-01') },
        ]);
        await approveSet(String(setId));
        await kpis.create(ctx, {
            code: 'twin',
            name: 'Twin',
            additive: true,
            factSource: 'turnover',
            filters: [{ setCode: 'focus' }],
        });
        const { version } = await createApprovedPlan(
            ['focus-turnover', 'twin'],
            '2026-01-01',
            '2026-12-31',
        );
        expect(Object.keys(version.snapshot?.sets ?? {})).toEqual(['focus']);
        expect(version.snapshot?.sets['focus'].runs).toEqual([
            { from: '2026-01', to: '2026-12', members: ['brand-a'] },
        ]);
        expect(version.snapshot?.kpis['twin'].filters).toEqual([{ setCode: 'focus' }]);
    });

    it('refuses a plan whose slice sets are too large for the period before storing anything', async () => {
        const { setId } = await focusKpi();
        for (let month = 1; month <= 6; month += 1) {
            const mm = String(month).padStart(2, '0');
            await dataSource.query(
                `INSERT INTO sales_slice_set_member (uuid, "setId", "subjectId", "validFrom", "validTo")
                 SELECT gen_random_uuid(), $1, 'm' || $2 || '-' || g, $3::date, ($3::date + interval '1 month - 1 day')::date
                   FROM generate_series(1, 9000) g`,
                [setId, mm, `2027-${mm}-01`],
            );
        }
        await expect(
            createApprovedPlan(['focus-turnover'], '2027-01-01', '2027-06-30'),
        ).rejects.toThrow(/too large for this period/);
        expect(await dataSource.query('SELECT 1 FROM sales_plan')).toHaveLength(0);
        expect(await dataSource.query('SELECT 1 FROM sales_plan_version')).toHaveLength(0);
    });

    it('refuses a plan longer than three years and freezes two plans of one KPI at the same time without deadlock', async () => {
        const { setId } = await focusKpi();
        await members.addMembers(ctx, setId, [
            { subjectId: 'brand-a', validFrom: d('2026-12-01') },
        ]);
        await expect(
            createApprovedPlan(['focus-turnover'], '2026-01-01', '2029-12-31', 'd-long'),
        ).rejects.toThrow(/at most 36 months/);
        await kpis.create(ctx, {
            code: 'second-kpi',
            name: 'Second',
            additive: true,
            factSource: 'turnover',
            filters: [{ setCode: 'focus' }],
        });
        await Promise.all([
            createApprovedPlan(['focus-turnover', 'second-kpi'], '2026-12-01', '2026-12-31', 'd-1'),
            createApprovedPlan(['second-kpi', 'focus-turnover'], '2026-12-01', '2026-12-31', 'd-2'),
        ]);
        expect(await dataSource.query('SELECT 1 FROM sales_plan')).toHaveLength(2);
    });

    it('does not change an existing plan when the set or the KPI is edited afterwards', async () => {
        const { setId } = await focusKpi();
        const [a] = await members.addMembers(ctx, setId, [
            { subjectId: 'brand-a', validFrom: d('2026-12-01') },
        ]);
        const { version } = await createApprovedPlan(
            ['focus-turnover'],
            '2026-12-01',
            '2026-12-31',
        );
        const before = (
            await dataSource.query('SELECT snapshot FROM sales_plan_version WHERE id = $1', [
                version.id,
            ])
        )[0].snapshot;
        await members.endMember(ctx, Number(a.id), d('2026-12-31'));
        await members.addMembers(ctx, setId, [
            { subjectId: 'brand-c', validFrom: d('2026-12-01') },
        ]);
        await kpis.update(ctx, 'focus-turnover', {
            code: 'focus-turnover',
            name: 'Changed',
            additive: false,
            factSource: 'gross-profit',
            filters: [],
        });
        const after = (
            await dataSource.query('SELECT snapshot FROM sales_plan_version WHERE id = $1', [
                version.id,
            ])
        )[0].snapshot;
        expect(after).toEqual(before);
        expect(after.kpis['focus-turnover']).toMatchObject({
            name: 'Focus turnover',
            definitionVersion: 1,
            additive: true,
        });
        expect(after.sets['focus'].runs).toEqual([
            { from: '2026-12', to: '2026-12', members: ['brand-a'] },
        ]);
    });

    it('keeps the frozen KPIs through a revision and refuses a lines save for a KPI the plan did not pick', async () => {
        await focusKpi();
        await kpis.create(ctx, {
            code: 'plain',
            name: 'Plain',
            additive: true,
            factSource: 'turnover',
        });
        const { plan, version } = await createApprovedPlan(
            ['focus-turnover'],
            '2026-12-01',
            '2026-12-31',
        );
        await expect(
            plans.saveLines(ctx, version.id as number, [
                {
                    key: 'd',
                    parentKey: null,
                    kind: 'department',
                    subjectId: 'dept-1',
                    metric: 'plain',
                    targetAmount: 1,
                    proposalAmount: null,
                    amount: 1,
                },
            ]),
        ).rejects.toThrow(/Unknown plan metric/);
        await plans.saveLines(ctx, version.id as number, [
            {
                key: 'd',
                parentKey: null,
                kind: 'department',
                subjectId: 'dept-1',
                metric: 'focus-turnover',
                targetAmount: 1,
                proposalAmount: null,
                amount: 1,
            },
        ]);
        await dataSource.query(`UPDATE sales_plan_version SET status = 'cancelled' WHERE id = $1`, [
            version.id,
        ]);
        const revised = await plans.revise(ctx, plan.id as number, null, '7');
        expect(revised.snapshot?.kpis['focus-turnover'].definitionVersion).toBe(1);
        expect(Object.keys(revised.snapshot?.kpis ?? {})).toEqual(['focus-turnover']);
    });

    it('refuses to create a KPI without a fact source and stores nothing', async () => {
        await expect(
            kpis.create(ctx, { code: 'no-source', name: 'No source', additive: true }),
        ).rejects.toMatchObject({ extensions: { code: 'KPI_FACT_SOURCE_REQUIRED' } });
        await expect(
            kpis.create(ctx, {
                code: 'no-weight',
                name: 'Weight',
                additive: true,
                unit: 'weight_kg',
            }),
        ).rejects.toMatchObject({ extensions: { code: 'KPI_FACT_SOURCE_REQUIRED' } });
        await expect(
            kpis.create(ctx, { code: 'bad', name: 'Bad', additive: true, factSource: 'magic' }),
        ).rejects.toMatchObject({ extensions: { code: 'KPI_FACT_SOURCE_UNSUPPORTED' } });
        const rows = await dataSource.query(
            `SELECT code FROM sales_plan_metric WHERE code IN ('no-source', 'no-weight', 'bad')`,
        );
        expect(rows).toEqual([]);
    });

    it('refuses an inactive KPI, one outside its window and a plan without KPIs', async () => {
        await focusKpi();
        await kpis.create(ctx, {
            code: 'seasonal',
            name: 'Seasonal',
            additive: true,
            factSource: 'turnover',
            validFrom: d('2027-03-01'),
            validTo: d('2027-05-31'),
        });
        await expect(createApprovedPlan(['seasonal'], '2026-12-01', '2026-12-31')).rejects.toThrow(
            /not available/,
        );
        await expect(
            createApprovedPlan(['seasonal'], '2027-04-01', '2027-04-30'),
        ).resolves.toBeTruthy();
        await kpis.setActive(ctx, 'focus-turnover', false);
        await expect(
            createApprovedPlan(['focus-turnover'], '2026-12-01', '2026-12-31', 'd2'),
        ).rejects.toThrow(/not available/);
        await expect(createApprovedPlan([], '2026-12-01', '2026-12-31', 'd3')).rejects.toThrow(
            /Pick 1 to/,
        );
        await expect(
            createApprovedPlan(['nope'], '2026-12-01', '2026-12-31', 'd4'),
        ).rejects.toThrow(/not available/);
    });
});
