import { describe, expect, it, vi } from 'vitest';

import { SalesPlanRangeSuggestionService } from '../../sales-plan-range-suggestion.service';

const ctx = {} as never;
const kpi = {
    name: 'Turnover',
    unit: 'money',
    additive: true,
    factSource: 'turnover',
    definitionVersion: 1,
    filters: [],
};

function make(basis: 'orders' | 'sales') {
    const fetchSplit = vi.fn(async () => ({ values: new Map([['c1', 100]]), complete: true }));
    const service = new SalesPlanRangeSuggestionService(
        {
            visibleLines: async () => ({
                version: {
                    status: 'draft',
                    basis,
                    snapshot: { kpis: { turnover: kpi }, sets: {} },
                },
                plan: { id: 1, territoryId: 5 },
                shown: [
                    { id: 7, kind: 'customer', subjectId: 'c1', metric: 'turnover', amount: 1000 },
                ],
            }),
        } as never,
        { pending: async () => [{ uuid: 'a' }] } as never,
        { movedPairs: async () => [{ customerErpId: 'c1', productErpId: 'p1' }] } as never,
        { fetchSplit } as never,
        { subjects: async () => new Map() } as never,
    );
    return { service, fetchSplit };
}

describe('range suggestions by basis', () => {
    it('suggests on the orders basis', async () => {
        const { service, fetchSplit } = make('orders');
        expect(await service.suggest(ctx, 1, true)).toHaveLength(1);
        expect(fetchSplit).toHaveBeenCalled();
    });

    it('gives no suggestion and reads no fact for a sales-basis plan', async () => {
        const { service, fetchSplit } = make('sales');
        expect(await service.suggest(ctx, 1, true)).toEqual([]);
        expect(fetchSplit).not.toHaveBeenCalled();
    });
});
