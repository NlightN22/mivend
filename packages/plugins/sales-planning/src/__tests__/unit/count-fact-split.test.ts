import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CountFactService, type CountSplit } from '../../count-fact.service';

const kpi = {
    name: 'Active base',
    unit: 'count',
    additive: false,
    factSource: 'activeUnits',
    definitionVersion: 1,
    filters: [],
    count: { countingUnit: 'partner', window: 'calendarMonth', thresholdAmount: null },
};

function make(outcome: string = 'OK') {
    const asked: Array<Record<string, unknown>> = [];
    const base = {
        countActiveUnits: vi.fn(async (request: Record<string, unknown>) => {
            asked.push(request);
            const periodStart = new Date('2026-11-01T00:00:00Z');
            return {
                outcome,
                rows: [
                    { setId: 'r0.0', periodStart, dimensionId: 'a', activeUnits: 2 },
                    { setId: 'r0.0', periodStart, dimensionId: '', activeUnits: 1 },
                    {
                        setId: 'r0.0',
                        periodStart: new Date('2026-10-01T00:00:00Z'),
                        dimensionId: 'a',
                        activeUnits: 9,
                    },
                ],
            };
        }),
    };
    const service = new CountFactService(
        {} as never,
        {
            visibleScope: async () => ({ visible: null, managers: null }),
            resolveGroups: async () => ({
                state: 'OK',
                productCategoryIds: [],
                customerGroupIds: [],
                empty: false,
            }),
        } as never,
        base as never,
        {
            onDays: async (_c: unknown, _t: number, days: string[]) =>
                new Map(days.map(d => [d, [{ partner: 'p1', ids: ['c1', 'c2'] }]])),
        } as never,
        { rangesFor: async () => null } as never,
    );
    const run = async (split: CountSplit) => {
        const outcomes = await service.read({} as never, {
            version: { snapshot: { kpis: { act: kpi }, sets: {} } } as never,
            plan: { territoryId: 5, periodStart: '2026-10-01', periodEnd: '2026-12-31' } as never,
            code: 'act',
            lines: [{ id: 1, parentLineId: null, kind: 'department', subjectId: 'dept' }] as never,
            read: { budget: { remaining: 25, exceeded: false }, scope: null },
            split,
        });
        return outcomes(1);
    };
    return { run, asked };
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('CountFactService split', () => {
    it('asks one call for the one month with the dimension and keeps that month rows only', async () => {
        const { run, asked } = make();
        const split: CountSplit = { month: '2026-11', by: 'PRODUCT_CATEGORY', rows: [] };
        const outcome = await run(split);
        expect(asked).toHaveLength(1);
        expect(asked[0]).toMatchObject({ split: { by: 'PRODUCT_CATEGORY' } });
        expect(asked[0].sets).toEqual([{ setId: 'r0.0', unitIds: ['c1', 'c2'] }]);
        expect(outcome.count?.months.map(m => m.month)).toEqual(['2026-11']);
        expect(split.rows.map(r => [r.dimensionId, r.activeUnits])).toEqual([
            ['a', 1],
            ['', 1],
        ]);
    });

    it('sends no split for a plain fact read', async () => {
        const { run, asked } = make();
        await run(undefined as never);
        expect(asked[0].split).toBeUndefined();
    });

    it('has no rows and a reason when analytics fails', async () => {
        const { run } = make('UNAVAILABLE');
        const split: CountSplit = { month: '2026-11', by: 'MANUFACTURER', rows: [] };
        expect(await run(split)).toMatchObject({ fact: null, reason: 'analytics unavailable' });
        expect(split.rows).toEqual([]);
    });

    it('has no figure for a month that has not started', async () => {
        const { run, asked } = make();
        const split: CountSplit = { month: '2027-01', by: 'MANUFACTURER', rows: [] };
        expect(await run(split)).toMatchObject({ fact: null, reason: 'period not started' });
        expect(asked).toHaveLength(0);
    });
});
