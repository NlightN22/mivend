import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestConnection } from 'shared';

import { CycleWindowFeedService } from '../../cycle-window-feed.service';
import { CycleWindowReadService } from '../../cycle-window-read.service';
import { CycleWindowService, type CycleWindowInput } from '../../cycle-window.service';
import { SalesPlanLineWriterService } from '../../sales-plan-line-writer.service';
import { SalesPlanReadService } from '../../sales-plan-read.service';
import {
    codeOf,
    ctx,
    dataSource,
    idOf,
    OWNER,
    parts,
    plans,
    resetHarness,
    row,
    scopes,
    startHarness,
    state,
    stopHarness,
} from './allocation-harness';

const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const MONTHS = ['2027-03-01', '2027-04-01', '2027-05-01'];
const END = ['2027-03-31', '2027-04-30', '2027-05-31'];
const TERRITORY = 5;
const monthFacts = new Map<number, number | null>();

let windows: CycleWindowService;
let reads: CycleWindowReadService;
let versions: number[] = [];
let historyCalls: string[] = [];
let historyFigures = new Map<string, number>();

const input = (over: Partial<CycleWindowInput> = {}): CycleWindowInput => ({
    territoryId: TERRITORY,
    partnerId: P1,
    metric: 'turnover',
    startMonth: '2027-03-01',
    endMonth: '2027-05-01',
    target: 1000,
    method: 'even',
    ...over,
});
const tree = [
    row('dept-1', null, 'department', 1000),
    row('head-1', 'dept-1', 'head', 600),
    row('mgr-1', 'head-1', 'manager', 300),
    { ...row(P1, 'mgr-1', 'partner', 200), subjectId: P1 },
    row('mgr-2', 'head-1', 'manager', 300),
    { ...row(P2, 'mgr-2', 'partner', 300), subjectId: P2 },
];
const lineAmounts = async (partner: string): Promise<number[]> =>
    (
        await dataSource.query(
            `SELECT l.amount, l."targetAmount" FROM sales_plan_line l JOIN sales_plan_version v ON v.id = l."versionId" JOIN sales_plan p ON p.id = v."planId" WHERE l."subjectId" = $1 AND l.kind = 'partner' ORDER BY p."periodStart"`,
            [partner],
        )
    ).map((r: { amount: string; targetAmount: string }) => {
        expect(r.amount).toBe(r.targetAmount);
        return Number(r.amount);
    });
const spreadRows = async (): Promise<number[]> =>
    (
        await dataSource.query(
            'SELECT amount FROM sales_partner_cycle_window_month ORDER BY "partnerUuid", month',
        )
    ).map((r: { amount: string }) => Number(r.amount));

beforeAll(async () => {
    await startHarness();
    const connection = createTestConnection(dataSource);
    const scopeService = { resolve: async () => state.scope } as never;
    const guard = { assertVisible: async () => undefined } as never;
    const history = {
        figures: async (_c: unknown, req: { from: string; childIds: number[] }) => {
            historyCalls.push(req.from);
            return new Map([[req.childIds[0], historyFigures.get(req.from) ?? 0]]);
        },
    } as never;
    const facts = {
        fact: async (_c: unknown, versionId: number, _p: unknown, _m: boolean, ids: number[]) => ({
            rows: [{ lineId: String(ids[0]), fact: monthFacts.get(versionId) ?? null }],
        }),
    } as never;
    const territories = {
        getUnscoped: async (_c: unknown, id: number) =>
            id === TERRITORY
                ? { headAdministratorId: '8' }
                : id === 6
                  ? { headAdministratorId: '50' }
                  : null,
    } as never;
    windows = new CycleWindowService(connection, scopeService, guard, history, territories);
    reads = new CycleWindowReadService(connection, scopeService, facts);
    feed = new CycleWindowFeedService(connection);
    const names = {
        subjects: async () => new Map(),
        departments: async () => new Map(),
        administratorsById: async () => new Map(),
    } as never;
    const read = new SalesPlanReadService(connection, scopeService, names);
    writer = new SalesPlanLineWriterService(connection, scopeService, read, guard, parts, feed);
});
let feed: CycleWindowFeedService;
let writer: SalesPlanLineWriterService;
afterAll(stopHarness);

beforeEach(async () => {
    await resetHarness();
    historyCalls = [];
    historyFigures = new Map();
    monthFacts.clear();
    versions = [];
    for (const [i, start] of MONTHS.entries()) {
        const { version } = await plans.createPlan(ctx, {
            periodStart: start,
            periodEnd: END[i],
            departmentErpId: 'dept-1',
            kpiCodes: ['turnover'],
            ownerAdministratorId: OWNER,
            basis: 'orders',
            createdByAdministratorId: OWNER,
        });
        await plans.saveLines(ctx, version.id as number, tree);
        versions.push(version.id as number);
    }
    await dataSource.query(`UPDATE sales_plan SET "territoryId" = $1`, [TERRITORY]);
});

describe('cycle windows', () => {
    it('spreads the target and feeds the partner line of each month draft', async () => {
        await windows.upsert(ctx, input());
        expect(await spreadRows()).toEqual([334, 333, 333]);
        expect(await lineAmounts(P1)).toEqual([334, 333, 333]);
        expect(await lineAmounts(P2)).toEqual([300, 300, 300]);
    });

    it('puts everything into the expected month and re-spreads on update', async () => {
        const made = await windows.upsert(
            ctx,
            input({ method: 'expected', expectedMonth: '2027-04-01' }),
        );
        expect(await lineAmounts(P1)).toEqual([0, 1000, 0]);
        await windows.upsert(ctx, input({ id: made.id, target: 600, method: 'even' }));
        expect(await lineAmounts(P1)).toEqual([200, 200, 200]);
        expect(await spreadRows()).toEqual([200, 200, 200]);
    });

    it('refuses an overlap, allows the next window and another partner', async () => {
        await windows.upsert(ctx, input({ endMonth: '2027-04-01' }));
        expect(await codeOf(windows.upsert(ctx, input({ startMonth: '2027-04-01' })))).toBe(
            'CYCLE_WINDOW_OVERLAP',
        );
        await windows.upsert(ctx, input({ startMonth: '2027-05-01', target: 50 }));
        await windows.upsert(ctx, input({ partnerId: P2, target: 90 }));
        expect(await lineAmounts(P1)).toEqual([500, 500, 50]);
    });

    it('refuses more than twelve months and a missing expected month', async () => {
        expect(await codeOf(windows.upsert(ctx, input({ endMonth: '2028-03-01' })))).toBe(
            'CYCLE_WINDOW_RANGE',
        );
        expect(await codeOf(windows.upsert(ctx, input({ method: 'expected' })))).toBe(
            'CYCLE_WINDOW_EXPECTED_MONTH',
        );
    });

    it('leaves an approved edition untouched and removes only the spread', async () => {
        await dataSource.query(`UPDATE sales_plan_version SET status = 'approved' WHERE id = $1`, [
            versions[0],
        ]);
        await windows.upsert(ctx, input());
        expect(await lineAmounts(P1)).toEqual([200, 333, 333]);
        const [made] = await reads.list(ctx, { partnerId: P1 });
        expect(await windows.remove(ctx, made.id)).toBe(true);
        expect(await spreadRows()).toEqual([]);
        expect(await lineAmounts(P1)).toEqual([200, 333, 333]);
    });

    it('reads the same month a year earlier for the history method', async () => {
        historyFigures = new Map([
            ['2026-03-01', 1],
            ['2026-04-01', 0],
            ['2026-05-01', 3],
        ]);
        await windows.upsert(ctx, input({ method: 'history', target: 400 }));
        expect(historyCalls).toEqual(['2026-03-01', '2026-04-01', '2026-05-01']);
        expect(await spreadRows()).toEqual([100, 0, 300]);
        historyFigures = new Map();
        expect(await codeOf(windows.upsert(ctx, input({ method: 'history', partnerId: P2 })))).toBe(
            'NO_BASIS',
        );
    });

    it('serialises concurrent writers on one partner and KPI', async () => {
        const results = await Promise.allSettled([
            windows.upsert(ctx, input({ endMonth: '2027-04-01', target: 100 })),
            windows.upsert(ctx, input({ startMonth: '2027-04-01', target: 900 })),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        const [made] = await reads.list(ctx, { partnerId: P1 });
        const rows = await spreadRows();
        expect(rows.reduce((a, b) => a + b, 0)).toBe(made.target);
        const [first, second] = await Promise.all([
            windows.upsert(ctx, {
                ...input(),
                id: made.id,
                startMonth: made.startMonth,
                endMonth: made.endMonth,
                target: 3000,
            }),
            windows.upsert(ctx, {
                ...input(),
                id: made.id,
                startMonth: made.startMonth,
                endMonth: made.endMonth,
                target: 6000,
            }),
        ]);
        expect([first.target, second.target].sort()).toEqual([3000, 6000]);
        const finalRows = await spreadRows();
        const final = (await reads.list(ctx, { partnerId: P1 }))[0];
        expect(finalRows.reduce((a, b) => a + b, 0)).toBe(final.target);
        const lines = await lineAmounts(P1);
        const byMonth = await dataSource.query(
            'SELECT amount FROM sales_partner_cycle_window_month ORDER BY month',
        );
        expect(
            lines.slice(
                MONTHS.indexOf(made.startMonth),
                MONTHS.indexOf(made.startMonth) + byMonth.length,
            ),
        ).toEqual(byMonth.map((r: { amount: string }) => Number(r.amount)));
    });

    it('shows a window only to who sees the partner line', async () => {
        await windows.upsert(ctx, input());
        await windows.upsert(ctx, input({ partnerId: P2 }));
        state.scope = scopes.manager();
        expect((await reads.list(ctx, {})).map(w => w.partnerId)).toEqual([P1]);
        state.scope = scopes.stranger();
        expect(await reads.list(ctx, {})).toEqual([]);
        state.scope = scopes.owner();
        expect(await reads.list(ctx, {})).toHaveLength(2);
    });

    it('gives a partner line added to a draft the window amount', async () => {
        await windows.upsert(
            ctx,
            input({ partnerId: P2, method: 'expected', expectedMonth: '2027-05-01', target: 800 }),
        );
        const draft = versions[2];
        const [gone] = await dataSource.query(
            `SELECT id FROM sales_plan_line WHERE "versionId" = $1 AND "subjectId" = $2`,
            [draft, P2],
        );
        await dataSource.query(`DELETE FROM sales_plan_line WHERE id = $1`, [gone.id]);
        const manager2 = await dataSource.query(
            `SELECT id FROM sales_plan_line WHERE "versionId" = $1 AND "subjectId" = 'mgr-2'`,
            [draft],
        );
        await writer.changeUnder(
            ctx,
            draft,
            manager2[0].id,
            [
                {
                    key: 'a',
                    kind: 'partner',
                    subjectId: P2,
                    metric: 'turnover',
                    targetAmount: 1,
                    amount: 1,
                },
            ],
            [],
        );
        const [added] = await dataSource.query(
            `SELECT amount FROM sales_plan_line WHERE "versionId" = $1 AND "subjectId" = $2`,
            [draft, P2],
        );
        expect(Number(added.amount)).toBe(800);
        expect(await idOf(P1)).toBeGreaterThan(0);
    });

    it('accumulates plan and fact over the window, a gap is not a zero', async () => {
        const made = await windows.upsert(
            ctx,
            input({ method: 'expected', expectedMonth: '2027-05-01' }),
        );
        monthFacts.set(versions[0], 0);
        monthFacts.set(versions[1], 0);
        monthFacts.set(versions[2], 1000);
        const done = await reads.progress(ctx, made.id, true);
        expect(done?.months.map(m => m.cumulativePlan)).toEqual([0, 0, 1000]);
        expect(done?.months.map(m => m.cumulativeFact)).toEqual([0, 0, 1000]);
        monthFacts.set(versions[1], null);
        const gap = await reads.progress(ctx, made.id, true);
        expect(gap?.months.map(m => m.cumulativeFact)).toEqual([0, null, null]);
    });

    it('refuses a foreign or missing territory and a window outside the caller', async () => {
        expect(await codeOf(windows.upsert(ctx, input({ territoryId: 6 })))).toBe('FORBIDDEN');
        expect(await codeOf(windows.upsert(ctx, input({ territoryId: 77 })))).toBe(
            'ENTITY_NOT_FOUND',
        );
        const made = await windows.upsert(ctx, input());
        state.scope = scopes.manager();
        expect(await codeOf(windows.upsert(ctx, input()))).toBe('FORBIDDEN');
        expect(await codeOf(windows.upsert(ctx, { ...input(), id: made.id }))).toBe('FORBIDDEN');
        state.scope = scopes.stranger();
        expect(await codeOf(windows.remove(ctx, made.id))).toBe('ENTITY_NOT_FOUND');
        expect(await spreadRows()).toEqual([334, 333, 333]);
        state.scope = { ...scopes.owner(), kind: 'all' };
        expect(await windows.remove(ctx, made.id)).toBe(true);
    });

    it('keeps old draft amounts on months that leave the window', async () => {
        const made = await windows.upsert(ctx, input());
        await windows.upsert(ctx, input({ id: made.id, startMonth: '2027-04-01', target: 200 }));
        expect(await spreadRows()).toEqual([100, 100]);
        expect(await lineAmounts(P1)).toEqual([334, 100, 100]);
    });

    it('never lets an own scope pass, even as the territory head', async () => {
        state.scope = { ...scopes.manager(), teamAdministratorIds: ['9', '8'] };
        expect(await codeOf(windows.upsert(ctx, input()))).toBe('FORBIDDEN');
        expect(await spreadRows()).toEqual([]);
    });
});
