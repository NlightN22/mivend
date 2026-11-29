import { describe, expect, it, vi } from 'vitest';

import { SalesPlanFactService } from '../../sales-plan-fact.service';
import type { FrozenKpi } from '../../types';

const line = (
    id: number,
    parentLineId: number | null,
    kind: string,
    subjectId: string,
    amount: number,
    metric = 'turnover',
): Record<string, unknown> => ({ id, parentLineId, kind, subjectId, metric, amount });

const kpi = (over: Partial<FrozenKpi> = {}): FrozenKpi => ({
    name: 'Turnover',
    unit: 'money',
    additive: true,
    factSource: 'turnover',
    definitionVersion: 1,
    filters: [],
    ...over,
});

interface Setup {
    visible?: number[];
    complete?: boolean;
    kpis?: Record<string, FrozenKpi>;
    basis?: 'orders' | 'sales';
    table?: 'unavailable' | 'ok';
    period?: [string, string];
    fetchImpl?: (...args: unknown[]) => Promise<unknown>;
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
    ].filter(l => (setup.visible ?? [1, 2, 3]).includes(l.id as number));
    const fetch = vi.fn(
        setup.fetchImpl ??
            (async () =>
                setup.table === 'unavailable'
                    ? null
                    : { values: new Map([['mgr-1', 12_345]]), complete: setup.complete ?? true }),
    );
    const service = new SalesPlanFactService(
        {
            getRepository: () => ({
                findOneByOrFail: async () => ({
                    periodStart: '2026-12-01',
                    periodEnd: '2026-12-31',
                }),
            }),
        } as never,
        {
            visibleLines: async () => ({
                version: {
                    planId: 1,
                    basis: setup.basis ?? 'orders',
                    snapshot: { kpis: setup.kpis ?? { turnover: kpi() } },
                },
                shown,
            }),
        } as never,
        { fetch } as never,
    );
    return { service, fetch };
}

const ctx = {} as never;
const row = <T extends { lineId: string }>(rows: T[], id: string): T | undefined =>
    rows.find(r => r.lineId === id);

describe('salesPlanFact', () => {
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
        expect(row(rows, '3')).toMatchObject({ fact: null, gap: null });
    });

    it('counts a missing key as zero only when the answer covered everything', async () => {
        const { service } = make({ complete: true });
        const { rows } = await service.fact(ctx, 1, 1, true);
        expect(row(rows, '3')).toMatchObject({ fact: 0, unavailableReason: null });
    });

    it('asks for nothing without the analytics right and says why', async () => {
        const { service, fetch } = make();
        const { rows } = await service.fact(ctx, 1, null, false);
        expect(fetch).not.toHaveBeenCalled();
        expect(
            rows.every(r => r.fact === null && r.unavailableReason === 'no analytics right'),
        ).toBe(true);
    });

    it('passes the frozen filters to the call', async () => {
        const filters = [
            {
                dimension: 'brand' as const,
                setCode: 'focus',
                setName: 'Focus',
                months: [{ month: '2026-12', members: ['m-1', 'm-2'] }],
            },
        ];
        const { service, fetch } = make({ kpis: { turnover: kpi({ filters }) } });
        await service.fact(ctx, 1, 1, true);
        expect(fetch).toHaveBeenCalledWith(
            ctx,
            'orders',
            'manager',
            expect.anything(),
            expect.objectContaining({ manufacturerIds: ['m-1', 'm-2'], lineMode: true }),
        );
    });

    it('gives no figure, with a reason, for a filter analytics cannot take on that basis', async () => {
        const brand = [
            {
                dimension: 'brand' as const,
                setCode: 'focus',
                setName: 'Focus',
                months: [{ month: '2026-12', members: ['m-1'] }],
            },
        ];
        const { service, fetch } = make({
            basis: 'sales',
            kpis: { turnover: kpi({ filters: brand }) },
        });
        const { rows } = await service.fact(ctx, 1, 1, true);
        expect(fetch).not.toHaveBeenCalled();
        expect(
            rows.every(r => r.fact === null && r.unavailableReason === 'unsupported filter'),
        ).toBe(true);
    });

    it('gives no figure for a set that had no members in the plan period, nor for a KPI without a source', async () => {
        const empty = [
            {
                dimension: 'customerGroup' as const,
                setCode: 'g',
                setName: 'G',
                months: [{ month: '2026-12', members: [] }],
            },
        ];
        const { service } = make({ kpis: { turnover: kpi({ filters: empty }) } });
        expect((await service.fact(ctx, 1, 1, true)).rows[0]).toMatchObject({
            fact: null,
            unavailableReason: 'empty slice set',
        });
        const none = make({ kpis: { turnover: kpi({ factSource: null }) } });
        expect((await none.service.fact(ctx, 1, 1, true)).rows[0]).toMatchObject({
            unavailableReason: 'no fact source',
        });
    });

    it('computes every KPI with its own frozen definition and reports analytics trouble as unavailable', async () => {
        const { service } = make({
            visible: [1, 2, 4],
            kpis: { turnover: kpi(), focus: kpi({ name: 'Focus', factSource: null }) },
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

    it('asks every month of a yearly plan with the members of that month and adds the months up', async () => {
        const brand = [
            {
                dimension: 'brand' as const,
                setCode: 'focus',
                setName: 'Focus',
                months: [
                    { month: '2026-12', members: ['a'] },
                    { month: '2027-01', members: ['b'] },
                    { month: '2027-02', members: ['a'] },
                ],
            },
        ];
        const asked: string[][] = [];
        const { service, fetch } = make({
            period: ['2026-12-01', '2027-02-28'],
            kpis: { turnover: kpi({ filters: brand }) },
            fetchImpl: async (...args: unknown[]) => {
                const filters = args[4] as { manufacturerIds: string[] };
                asked.push(filters.manufacturerIds);
                return {
                    values: new Map([['mgr-1', filters.manufacturerIds[0] === 'a' ? 100 : 50]]),
                    complete: true,
                };
            },
        });
        const { rows } = await service.fact(ctx, 1, 1, true);
        expect(fetch).toHaveBeenCalledTimes(3);
        expect(asked.sort()).toEqual([['a'], ['a'], ['b']]);
        expect(row(rows, '2')).toMatchObject({ fact: 250, unavailableReason: null });
    });

    it('gives no figure when one month fails, is empty or cannot be asked: never a partial sum', async () => {
        const months = (members: string[]): Array<{ month: string; members: string[] }> => [
            { month: '2026-12', members: ['a'] },
            { month: '2027-01', members },
        ];
        const filter = (members: string[]): FrozenKpi['filters'] => [
            { dimension: 'brand' as const, setCode: 'f', setName: 'F', months: months(members) },
        ];
        const failing = make({
            period: ['2026-12-01', '2027-01-31'],
            kpis: { turnover: kpi({ filters: filter(['b']) }) },
            fetchImpl: async (...args: unknown[]) =>
                (args[4] as { manufacturerIds: string[] }).manufacturerIds[0] === 'b'
                    ? null
                    : { values: new Map([['mgr-1', 100]]), complete: true },
        });
        expect((await failing.service.fact(ctx, 1, 1, true)).rows[0]).toMatchObject({
            fact: null,
            unavailableReason: 'analytics unavailable',
        });
        const empty = make({
            period: ['2026-12-01', '2027-01-31'],
            kpis: { turnover: kpi({ filters: filter([]) }) },
        });
        expect((await empty.service.fact(ctx, 1, 1, true)).rows[0]).toMatchObject({
            fact: null,
            unavailableReason: 'empty slice set',
        });
    });

    it('refuses a request that would evaluate too many calls instead of answering part of it', async () => {
        const many = Array.from({ length: 210 }, (_, i) => ({
            month: `${2000 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`,
            members: ['a'],
        }));
        const { service, fetch } = make({
            period: ['2000-01-01', '2017-12-31'],
            kpis: {
                turnover: kpi({
                    filters: [
                        { dimension: 'brand' as const, setCode: 'f', setName: 'F', months: many },
                    ],
                }),
            },
        });
        const { rows } = await service.fact(ctx, 1, 1, true);
        expect(fetch).not.toHaveBeenCalled();
        expect(
            rows.every(r => r.fact === null && r.unavailableReason === 'fact request too large'),
        ).toBe(true);
    });
});
