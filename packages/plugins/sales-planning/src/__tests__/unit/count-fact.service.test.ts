import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { QueryTooLargeError } from 'shared';

import { CountFactService } from '../../count-fact.service';
import type { PartnerSet } from '../../count-fact-plan';
import type { FrozenKpi, FrozenSet } from '../../types';

const set = (partner: string, ...ids: string[]): PartnerSet => ({ partner, ids });
// Two counterparties under one partner, one under another and a partner without any.
const DEFAULT_SETS = [set('p1', 'c1', 'c2'), set('p2', 'c3'), set('p3')];

const kpi = (over: Partial<FrozenKpi> = {}): FrozenKpi => ({
    name: 'Active base',
    unit: 'count',
    additive: false,
    factSource: 'activeUnits',
    definitionVersion: 1,
    filters: [],
    count: { countingUnit: 'partner', window: 'calendarMonth', thresholdAmount: 150_000 },
    ...over,
});

const LINES = [
    { id: 1, parentLineId: null, kind: 'department', subjectId: 'dept' },
    { id: 2, parentLineId: 1, kind: 'head', subjectId: 'head-1' },
    { id: 3, parentLineId: 2, kind: 'manager', subjectId: 'mgr-1' },
    { id: 4, parentLineId: 1, kind: 'manager', subjectId: 'other' },
];

interface Setup {
    kpi?: FrozenKpi;
    sets?: Record<string, FrozenSet>;
    members?: Record<string, PartnerSet[]> | null;
    visible?: string[] | null;
    answer?: { outcome: string; rows: unknown[] };
    ranges?: unknown;
    rangesThrow?: Error;
    budget?: number;
    period?: [string, string];
    groups?: unknown;
}

function make(setup: Setup = {}) {
    const asked: Array<Record<string, unknown>> = [];
    const days: string[][] = [];
    const base = {
        countActiveUnits: vi.fn(async (request: Record<string, unknown>) => {
            asked.push(request);
            const sets = request.sets as Array<{ setId: string; unitIds: string[] }>;
            return (
                setup.answer ?? {
                    outcome: 'OK',
                    rows: sets.flatMap(s =>
                        ['2026-10-01', '2026-11-01', '2026-12-01'].map((day, i) => ({
                            setId: s.setId,
                            periodStart: new Date(`${day}T00:00:00Z`),
                            activeUnits: Math.max(s.unitIds.length - i, 0),
                        })),
                    ),
                }
            );
        }),
    };
    const members = {
        onDays: vi.fn(async (_c: unknown, _t: number, asked: string[]) => {
            days.push(asked);
            if (setup.members === null) return null;
            const table = setup.members ?? {};
            return new Map(asked.map(d => [d, table[d] ?? DEFAULT_SETS]));
        }),
    };
    const slices = {
        visibleScope: async () => ({
            visible:
                setup.visible === undefined || setup.visible === null
                    ? null
                    : new Set(setup.visible),
            managers: null,
        }),
        resolveGroups: async () =>
            setup.groups ?? {
                state: 'OK',
                productCategoryIds: [],
                customerGroupIds: [],
                empty: false,
            },
    };
    const service = new CountFactService(
        {} as never,
        slices as never,
        base as never,
        members as never,
        {
            rangesFor: async () => {
                if (setup.rangesThrow) throw setup.rangesThrow;
                return setup.ranges ?? null;
            },
        } as never,
    );
    const budget = { remaining: setup.budget ?? 25, exceeded: false };
    const run = async (): Promise<ReturnType<Awaited<ReturnType<CountFactService['read']>>>[]> => {
        const outcomes = await service.read({} as never, {
            version: {
                snapshot: {
                    kpis: { act: setup.kpi ?? kpi() },
                    sets: setup.sets ?? {},
                    head: { erpId: 'head-1' },
                    assignee: { erpId: 'mgr-1' },
                },
            } as never,
            plan: {
                territoryId: 5,
                periodStart: setup.period?.[0] ?? '2026-10-01',
                periodEnd: setup.period?.[1] ?? '2026-12-31',
            } as never,
            code: 'act',
            lines: LINES as never,
            read: { budget, scope: null },
        });
        return LINES.map(l => outcomes(l.id));
    };
    return { run, asked, days, base, members, budget };
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('CountFactService', () => {
    it('counts each started month on its own: the same node set shares a call, nothing is added up', async () => {
        const { run, asked } = make();
        const [dept, head, manager, outside] = await run();
        expect(asked).toHaveLength(1);
        expect(asked[0].sets).toEqual([
            { setId: 'r0.0', unitIds: ['c1', 'c2'] },
            { setId: 'r0.1', unitIds: ['c3'] },
        ]);
        for (const outcome of [dept, head, manager]) {
            expect(outcome.fact).toBe(0);
            expect(outcome.count).toEqual({
                month: '2026-12',
                months: [
                    { month: '2026-10', fact: 2, base: 3, unavailableReason: null },
                    { month: '2026-11', fact: 1, base: 3, unavailableReason: null },
                    { month: '2026-12', fact: 0, base: 3, unavailableReason: null },
                ],
            });
        }
        expect(outside).toMatchObject({ fact: null, reason: 'no customer set' });
    });

    it('sends the exact request: the month window, the frozen threshold, net sales basis filters and the set', async () => {
        const { run, asked } = make({
            kpi: kpi({ filters: [{ setCode: 'brands' }] }),
            sets: {
                brands: {
                    dimension: 'brand',
                    name: 'Focus',
                    runs: [{ from: '2026-10', to: '2026-12', members: ['b1'] }],
                },
            },
            groups: { state: 'OK', productCategoryIds: [], customerGroupIds: ['g9'], empty: false },
        });
        await run();
        expect(asked[0]).toMatchObject({
            threshold: '1500.00',
            filters: { manufacturerIds: ['b1'], counterpartyGroupIds: ['g9'] },
        });
        const from = asked[0].from as Date;
        const to = asked[0].to as Date;
        expect(from.getTime()).toBeLessThan(to.getTime());
        expect((to.getTime() - from.getTime()) / 86_400_000).toBeGreaterThanOrEqual(92);
    });

    it('sends no threshold when the KPI has none', async () => {
        const { run, asked } = make({
            kpi: kpi({
                count: {
                    countingUnit: 'partner',
                    window: 'calendarMonth',
                    thresholdAmount: null,
                },
            }),
        });
        await run();
        expect(asked[0].threshold).toBe('');
    });

    it('takes the members of a finished month on its last day and of the running one today', async () => {
        const { run, days } = make();
        await run();
        expect(days[0]).toEqual(['2026-10-31', '2026-11-30', '2026-12-10']);
    });

    it('asks only for months that have started', async () => {
        const { run, days } = make({ period: ['2026-12-01', '2027-03-31'] });
        const [dept] = await run();
        expect(days[0]).toEqual(['2026-12-10']);
        expect(dept.count?.months.map(m => m.month)).toEqual(['2026-12']);
    });

    it('answers a period that has not started without a call', async () => {
        const { run, base } = make({ period: ['2027-01-01', '2027-03-31'] });
        expect((await run())[0]).toMatchObject({ fact: null, reason: 'period not started' });
        expect(base.countActiveUnits).not.toHaveBeenCalled();
    });

    it('gives each distinct member set of the months its own set in one call', async () => {
        const { run, asked } = make({
            members: {
                '2026-10-31': [set('p1', 'c1')],
                '2026-11-30': [set('p1', 'c1', 'c2')],
                '2026-12-10': [set('p1', 'c1')],
            },
        });
        const [dept] = await run();
        expect(asked).toHaveLength(1);
        expect(asked[0].sets).toEqual([
            { setId: 'r0.0', unitIds: ['c1'] },
            { setId: 'r1.0', unitIds: ['c1', 'c2'] },
        ]);
        expect(dept.count?.months.map(m => [m.month, m.fact, m.base])).toEqual([
            ['2026-10', 1, 1],
            ['2026-11', 1, 1],
            ['2026-12', 0, 1],
        ]);
    });

    it('has no figure, and no call, when the scope hides any member of the node', async () => {
        const { run, base } = make({ visible: ['c1', 'c2'] });
        const [dept] = await run();
        expect(dept).toMatchObject({ fact: null, reason: 'customers hidden' });
        expect(dept.count?.months.every(m => m.fact === null && m.base === null)).toBe(true);
        expect(base.countActiveUnits).not.toHaveBeenCalled();
    });

    it('counts when every member is visible', async () => {
        const { run } = make({ visible: ['c1', 'c2', 'c3', 'zz'] });
        expect((await run())[0].count?.months[0]).toMatchObject({ fact: 2, base: 3 });
    });

    it.each([
        ['UNAVAILABLE', 'analytics unavailable'],
        ['NOT_CONFIGURED', 'analytics unavailable'],
        ['TOO_LARGE', 'fact request too large'],
    ])('answers %s with the reason and no number', async (outcome, reason) => {
        const { run } = make({ answer: { outcome, rows: [] } });
        const [dept] = await run();
        expect(dept).toMatchObject({ fact: null, reason });
        expect(dept.count?.months.every(m => m.fact === null)).toBe(true);
    });

    it('spends the shared call budget and answers too large when it is out', async () => {
        const { run, base, budget } = make({ budget: 0 });
        expect((await run())[0]).toMatchObject({ fact: null, reason: 'fact request too large' });
        expect(base.countActiveUnits).not.toHaveBeenCalled();
        expect(budget.exceeded).toBe(true);
    });

    it('has no figure for a territory with product ranges, which a customer set cannot express', async () => {
        const { run, base } = make({
            ranges: { mode: 'primary', rows: [{ unit: 'c1' }] },
        });
        expect((await run())[0]).toMatchObject({ fact: null, reason: 'product range not counted' });
        expect(base.countActiveUnits).not.toHaveBeenCalled();
    });

    it('answers the product range reason, not an error, when the range rows are too many to read', async () => {
        const { run, base } = make({ rangesThrow: new QueryTooLargeError(100_000) });
        expect((await run())[0]).toMatchObject({ fact: null, reason: 'product range not counted' });
        expect(base.countActiveUnits).not.toHaveBeenCalled();
    });

    it('does not hide other range read errors', async () => {
        const { run } = make({ rangesThrow: new Error('db down') });
        await expect(run()).rejects.toThrow('db down');
    });

    it('has no figure for a product territory', async () => {
        const { run } = make({ members: null });
        expect((await run())[0]).toMatchObject({ reason: 'product range not counted' });
    });

    it('has no figure for a filter the call cannot say', async () => {
        const { run, base } = make({
            kpi: kpi({ filters: [{ setCode: 'cats' }] }),
            sets: { cats: { dimension: 'region' as never, name: 'x', runs: [] } },
        });
        expect((await run())[0]).toMatchObject({ fact: null, reason: 'unsupported filter' });
        expect(base.countActiveUnits).not.toHaveBeenCalled();
    });

    it('counts a node without customers as zero, with no call', async () => {
        const { run, base } = make({
            members: { '2026-10-31': [], '2026-11-30': [], '2026-12-10': [] },
        });
        const [dept] = await run();
        expect(dept).toMatchObject({ fact: 0, reason: null });
        expect(base.countActiveUnits).not.toHaveBeenCalled();
    });

    it('counts a partner without counterparties in the base, never as active, with no call', async () => {
        const day = [set('p3'), set('p4')];
        const { run, base } = make({
            members: { '2026-10-31': day, '2026-11-30': day, '2026-12-10': day },
        });
        const [dept] = await run();
        expect(dept.count?.months.map(m => [m.fact, m.base])).toEqual([
            [0, 2],
            [0, 2],
            [0, 2],
        ]);
        expect(base.countActiveUnits).not.toHaveBeenCalled();
    });

    it('counts a partner once when several of its counterparties are active', async () => {
        const day = [set('p1', 'c1', 'c2', 'c3')];
        const { run } = make({
            members: { '2026-10-31': day, '2026-11-30': day, '2026-12-10': day },
        });
        const rows = (await run())[0].count?.months;
        expect(rows?.find(m => m.month === '2026-10')).toMatchObject({ fact: 1, base: 1 });
    });
});
