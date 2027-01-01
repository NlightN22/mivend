import { describe, expect, it, vi } from 'vitest';

import { SalesPlanFactService } from '../../sales-plan-fact.service';
import type { FrozenKpi, FrozenSet } from '../../types';

const line = (
    id: number,
    parentLineId: number | null,
    kind: string,
    subjectId: string,
    amount: number,
    metric = 'turnover',
): Record<string, unknown> => ({ id, parentLineId, kind, subjectId, metric, amount });

const kpi = (setCodes: string[] = [], over: Partial<FrozenKpi> = {}): FrozenKpi => ({
    name: 'Turnover',
    unit: 'money',
    additive: true,
    factSource: 'turnover',
    definitionVersion: 1,
    filters: setCodes.map(setCode => ({ setCode })),
    ...over,
});

const brands = (runs: FrozenSet['runs']): FrozenSet => ({
    dimension: 'brand',
    name: 'Focus',
    runs,
});
const run = (from: string, to: string, members: string[]): FrozenSet['runs'][number] => ({
    from,
    to,
    members,
});

const LINKS = new Map();

interface Setup {
    visible?: number[];
    complete?: boolean;
    kpis?: Record<string, FrozenKpi>;
    sets?: Record<string, FrozenSet>;
    basis?: 'orders' | 'sales';
    table?: 'unavailable' | 'ok';
    period?: [string, string];
    // Extra KPI codes, each with a manager line.
    metrics?: string[];
    fetchImpl?: (...args: unknown[]) => Promise<unknown>;
    pendingChanges?: Array<{ effectiveFrom: string }>;
    counts?: { read: (...args: unknown[]) => unknown };
}

function make(setup: Setup = {}): {
    service: SalesPlanFactService;
    fetch: ReturnType<typeof vi.fn>;
} {
    const shown = [
        line(1, null, 'department', 'dept', 1000),
        line(2, 1, 'manager', 'mgr-1', 500),
        line(3, 1, 'manager', 'mgr-2', 400),
        line(4, 1, 'manager', 'mgr-1', 90, 'focus'),
    ]
        .filter(l => (setup.visible ?? [1, 2, 3]).includes(l.id as number))
        .concat(
            (setup.metrics ?? []).map((code, i) => line(10 + i, 1, 'manager', 'mgr-1', 1, code)),
        );
    const fetch = vi.fn(
        setup.fetchImpl ??
            (async () =>
                setup.table === 'unavailable'
                    ? null
                    : {
                          values: new Map([['mgr-1', 12_345]]),
                          complete: setup.complete ?? true,
                          currency: 'RUB',
                      }),
    );
    const service = new SalesPlanFactService(
        {
            getRepository: () => ({
                findOneByOrFail: async () => ({
                    periodStart: setup.period?.[0] ?? '2026-12-01',
                    periodEnd: setup.period?.[1] ?? '2026-12-31',
                }),
            }),
        } as never,
        {
            visibleLines: async () => ({
                version: {
                    planId: 1,
                    basis: setup.basis ?? 'orders',
                    snapshot: { kpis: setup.kpis ?? { turnover: kpi() }, sets: setup.sets ?? {} },
                },
                shown,
            }),
        } as never,
        { fetch } as never,
        { rangesFor: async () => null } as never,
        { pending: async () => setup.pendingChanges ?? [] } as never,
        { windows: async () => null } as never,
        { membership: async () => LINKS } as never,
        {} as never,
        (setup.counts ?? {}) as never,
        {} as never,
    );
    return { service, fetch };
}

const ctx = {} as never;
const row = <T extends { lineId: string }>(rows: T[], id: string): T | undefined =>
    rows.find(r => r.lineId === id);
const filters = (call: unknown[]): { manufacturerIds: string[] } =>
    call[4] as { manufacturerIds: string[] };

describe('salesPlanFact', () => {
    it('gives every KPI of a sales read its own full call budget', async () => {
        const budgets: Array<{ remaining: number }> = [];
        const counts = {
            read: async (...args: unknown[]) => {
                const { budget } = (args[1] as { read: { budget: { remaining: number } } }).read;
                budgets.push({ ...budget });
                budget.remaining = 0;
                return () => ({ fact: 1, reason: null, outside: null });
            },
        };
        const countKpi = kpi([], { unit: 'count', factSource: 'count' });
        const { service } = make({
            basis: 'sales',
            kpis: { turnover: countKpi, a: countKpi, b: countKpi },
            metrics: ['a', 'b'],
            counts,
        });
        await service.fact(ctx, 1, 1, true);
        expect(budgets.map(b => b.remaining)).toEqual([4, 4, 4]);
    });

    it('answers for the visible lines only: a manager gets no row for the department or a colleague', async () => {
        const { service } = make({ visible: [2] });
        const { rows } = await service.fact(ctx, 1, null, true);
        expect(rows).toEqual([
            expect.objectContaining({ lineId: '2', plan: 500, fact: 12_345, gap: 12_345 - 500 }),
        ]);
    });

    it('has no fact for a manager the limited analytics answer left out, never zero', async () => {
        const { service } = make({ complete: false });
        const { rows } = await service.fact(ctx, 1, 1, true);
        expect(row(rows, '2')).toMatchObject({ fact: 12_345 });
        expect(row(rows, '3')).toMatchObject({
            fact: null,
            gap: null,
            unavailableReason: 'customers hidden',
        });
    });

    it('counts a missing key as zero only when the answer covered everything', async () => {
        const { service } = make({ complete: true });
        const { rows } = await service.fact(ctx, 1, 1, true);
        expect(row(rows, '3')).toMatchObject({ fact: 0, unavailableReason: null });
    });

    it('says analytics unavailable, not hidden, when the table itself is missing', async () => {
        const { service } = make({ table: 'unavailable' });
        const { rows } = await service.fact(ctx, 1, 1, true);
        expect(row(rows, '2')).toMatchObject({
            fact: null,
            unavailableReason: 'analytics unavailable',
        });
    });

    it('asks for nothing without the analytics right and says why', async () => {
        const { service, fetch } = make();
        const { rows } = await service.fact(ctx, 1, null, false);
        expect(fetch).not.toHaveBeenCalled();
        expect(
            rows.every(r => r.fact === null && r.unavailableReason === 'no analytics right'),
        ).toBe(true);
    });

    it('passes the frozen members to the call', async () => {
        const { service, fetch } = make({
            kpis: { turnover: kpi(['focus']) },
            sets: { focus: brands([run('2026-12', '2026-12', ['m-1', 'm-2'])]) },
        });
        await service.fact(ctx, 1, 1, true);
        expect(fetch).toHaveBeenCalledWith(
            ctx,
            'orders',
            'manager',
            expect.anything(),
            expect.objectContaining({ manufacturerIds: ['m-1', 'm-2'], lineMode: true }),
        );
    });

    it('gives no figure, with a reason, for a slice dimension no call can filter by', async () => {
        const { service, fetch } = make({
            basis: 'sales',
            kpis: { turnover: kpi(['focus']) },
            sets: {
                focus: {
                    ...brands([run('2026-12', '2026-12', ['g-1'])]),
                    dimension: 'retired' as FrozenSet['dimension'],
                },
            },
        });
        const { rows } = await service.fact(ctx, 1, 1, true);
        expect(fetch).not.toHaveBeenCalled();
        expect(
            rows.every(r => r.fact === null && r.unavailableReason === 'unsupported filter'),
        ).toBe(true);
    });

    it('reads a brand KPI on the sales basis with the brand as a filter', async () => {
        const { service, fetch } = make({
            basis: 'sales',
            kpis: { turnover: kpi(['focus']) },
            sets: { focus: brands([run('2026-12', '2026-12', ['m-1'])]) },
        });
        const { rows } = await service.fact(ctx, 1, 1, true);
        expect(rows.some(r => r.fact !== null)).toBe(true);
        expect(rows.every(r => r.fact === null || r.linesWithoutVat)).toBe(true);
        expect(fetch.mock.calls[0][1]).toBe('sales');
        expect(fetch.mock.calls[0].at(-1)).toMatchObject({
            manufacturerIds: ['m-1'],
            lineMode: true,
        });
    });

    it('does not mark a plain turnover on the sales basis as line sums', async () => {
        const { service } = make({ basis: 'sales', kpis: { turnover: kpi() } });
        const { rows } = await service.fact(ctx, 1, 1, true);
        expect(rows.some(r => r.linesWithoutVat)).toBe(false);
    });

    it('gives no figure for a set that had no members in the plan period, nor for a KPI without a source', async () => {
        const { service } = make({
            kpis: { turnover: kpi(['focus']) },
            sets: { focus: brands([run('2026-12', '2026-12', [])]) },
        });
        expect((await service.fact(ctx, 1, 1, true)).rows[0]).toMatchObject({
            fact: null,
            unavailableReason: 'empty slice set',
        });
        const none = make({ kpis: { turnover: kpi([], { factSource: null }) } });
        expect((await none.service.fact(ctx, 1, 1, true)).rows[0]).toMatchObject({
            unavailableReason: 'no fact source',
        });
    });

    it('computes every KPI with its own frozen definition and reports analytics trouble as unavailable', async () => {
        const { service } = make({
            visible: [1, 2, 4],
            kpis: { turnover: kpi(), focus: kpi([], { name: 'Focus', factSource: null }) },
        });
        const { rows } = await service.fact(ctx, 1, 1, true);
        expect(row(rows, '2')).toMatchObject({ metric: 'turnover', fact: 12_345 });
        expect(row(rows, '4')).toMatchObject({
            metric: 'focus',
            fact: null,
            unavailableReason: 'no fact source',
        });
        const down = make({ table: 'unavailable' });
        expect((await down.service.fact(ctx, 1, 1, true)).rows[0]).toMatchObject({
            fact: null,
            unavailableReason: 'analytics unavailable',
        });
    });

    it('asks each run of a yearly plan with the members of that run and adds them up', async () => {
        const asked: string[][] = [];
        const { service, fetch } = make({
            period: ['2026-12-01', '2027-02-28'],
            kpis: { turnover: kpi(['focus']) },
            sets: {
                focus: brands([
                    run('2026-12', '2026-12', ['a']),
                    run('2027-01', '2027-01', ['b']),
                    run('2027-02', '2027-02', ['a']),
                ]),
            },
            fetchImpl: async (...args: unknown[]) => {
                asked.push(filters(args).manufacturerIds);
                return {
                    values: new Map([
                        ['mgr-1', filters(args).manufacturerIds[0] === 'a' ? 100 : 50],
                    ]),
                    complete: true,
                    currency: 'RUB',
                };
            },
        });
        const { rows } = await service.fact(ctx, 1, 1, true);
        expect(fetch).toHaveBeenCalledTimes(3);
        expect(asked.sort()).toEqual([['a'], ['a'], ['b']]);
        expect(row(rows, '2')).toMatchObject({ fact: 250, unavailableReason: null });
    });

    it('asks once for months that kept the same members', async () => {
        const { service, fetch } = make({
            period: ['2026-01-01', '2026-12-31'],
            kpis: { turnover: kpi(['focus']) },
            sets: { focus: brands([run('2026-01', '2026-12', ['a'])]) },
        });
        await service.fact(ctx, 1, 1, true);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('gives no figure when one run fails, is empty or cannot be asked: never a partial sum', async () => {
        const sets = {
            focus: brands([run('2026-12', '2026-12', ['a']), run('2027-01', '2027-01', ['b'])]),
        };
        const failing = make({
            period: ['2026-12-01', '2027-01-31'],
            kpis: { turnover: kpi(['focus']) },
            sets,
            fetchImpl: async (...args: unknown[]) =>
                filters(args).manufacturerIds[0] === 'b'
                    ? null
                    : { values: new Map([['mgr-1', 100]]), complete: true, currency: 'RUB' },
        });
        expect((await failing.service.fact(ctx, 1, 1, true)).rows[0]).toMatchObject({
            fact: null,
            unavailableReason: 'analytics unavailable',
        });
        const empty = make({
            period: ['2026-12-01', '2027-01-31'],
            kpis: { turnover: kpi(['focus']) },
            sets: {
                focus: brands([run('2026-12', '2026-12', ['a']), run('2027-01', '2027-01', [])]),
            },
        });
        expect((await empty.service.fact(ctx, 1, 1, true)).rows[0]).toMatchObject({
            fact: null,
            unavailableReason: 'empty slice set',
        });
    });

    it('does not add months answered in different currencies', async () => {
        const { service } = make({
            period: ['2026-12-01', '2027-01-31'],
            kpis: { turnover: kpi(['focus']) },
            sets: {
                focus: brands([run('2026-12', '2026-12', ['a']), run('2027-01', '2027-01', ['b'])]),
            },
            fetchImpl: async (...args: unknown[]) => ({
                values: new Map([['mgr-1', 100]]),
                complete: true,
                currency: filters(args).manufacturerIds[0] === 'a' ? 'RUB' : 'USD',
            }),
        });
        expect((await service.fact(ctx, 1, 1, true)).rows[0]).toMatchObject({
            fact: null,
            unavailableReason: 'mixed currencies',
        });
    });

    it('refuses a request that would evaluate too many calls instead of answering part of it', async () => {
        const runs = Array.from({ length: 36 }, (_, i) => {
            const month = `${2026 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
            return run(month, month, [`m-${i}`]);
        });
        const codes = ['k1', 'k2', 'k3', 'k4', 'k5', 'k6'];
        const { service, fetch } = make({
            period: ['2026-01-01', '2028-12-31'],
            metrics: codes,
            kpis: Object.fromEntries([
                ['turnover', kpi(['focus'])],
                ...codes.map(c => [c, kpi(['focus'])]),
            ]),
            sets: { focus: brands(runs) },
        });
        const { rows } = await service.fact(ctx, 1, 1, true);
        expect(fetch).not.toHaveBeenCalled();
        expect(
            rows.every(r => r.fact === null && r.unavailableReason === 'fact request too large'),
        ).toBe(true);
    });

    it('marks every row with the earliest uncovered range change day, and nothing when none is pending', async () => {
        const marked = make({
            pendingChanges: [{ effectiveFrom: '2026-12-10' }, { effectiveFrom: '2026-12-02' }],
        });
        const rows = (await marked.service.fact(ctx, 1, null, true)).rows;
        expect(rows.every(r => r.rangeChangedOn === '2026-12-02')).toBe(true);
        const plain = (await make().service.fact(ctx, 1, null, true)).rows;
        expect(plain.every(r => r.rangeChangedOn === null)).toBe(true);
    });
});
