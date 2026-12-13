import { describe, expect, it, vi } from 'vitest';

import { SalesPlanRangeSuggestionService } from '../../sales-plan-range-suggestion.service';

const ctx = {} as never;
const P1 = '00000000-0000-4000-8000-000000000001';
const P2 = '00000000-0000-4000-8000-000000000002';
const kpi = {
    name: 'Turnover',
    unit: 'money',
    additive: true,
    factSource: 'turnover',
    definitionVersion: 1,
    filters: [],
};

function make(basis: 'orders' | 'sales') {
    const fetchSplit = vi.fn(async () => ({
        values: new Map([[`${P1}|c1`, 100]]),
        complete: true,
    }));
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
                    { id: 7, kind: 'partner', subjectId: P1, metric: 'turnover', amount: 1000 },
                    { id: 8, kind: 'partner', subjectId: P2, metric: 'turnover', amount: 500 },
                ],
            }),
        } as never,
        { pending: async () => [{ uuid: 'a' }] } as never,
        { movedPairs: async () => [{ customerErpId: 'c1', productErpId: 'p1' }] } as never,
        { fetchSplit } as never,
        { subjects: async () => new Map() } as never,
        {
            links: async () => [
                { partnerUuid: P1, erpId: 'c1', from: '2026-01-01', to: null },
                { partnerUuid: P2, erpId: 'c2', from: '2026-01-01', to: null },
            ],
        } as never,
    );
    return { service, fetchSplit };
}

describe('range suggestions by basis', () => {
    it('suggests for the partner whose counterparty moved, on the orders basis', async () => {
        const { service, fetchSplit } = make('orders');
        const found = await service.suggest(ctx, 1, true);
        expect(found).toHaveLength(1);
        expect(found[0]).toMatchObject({ lineId: '7', subjectId: P1 });
        expect(fetchSplit).toHaveBeenCalled();
        const asked = fetchSplit.mock.calls[0] as unknown as [unknown, { customers: string[] }];
        expect(asked[1].customers).toEqual([`${P1}|c1`]);
    });

    it('gives no suggestion and reads no fact for a sales-basis plan', async () => {
        const { service, fetchSplit } = make('sales');
        expect(await service.suggest(ctx, 1, true)).toEqual([]);
        expect(fetchSplit).not.toHaveBeenCalled();
    });
});
