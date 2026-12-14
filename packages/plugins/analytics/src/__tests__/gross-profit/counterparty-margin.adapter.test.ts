import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { CounterpartyMarginPort } from '@mivend/plugin-counterparty';

import { CounterpartyMarginAdapter } from '../../gross-profit/counterparty-margin.adapter';

const ctx = {} as RequestContext;
const request = {
    customerErpIds: ['a', 'b'],
    from: new Date('2030-01-01'),
    to: new Date('2030-02-01'),
    manufacturerId: 'm1',
    productCategoryId: null,
};
const row = (revenue: string | null, profit: string | null, linesWithCost = 2) => ({
    coveredRevenueNet: revenue,
    grossProfit: profit,
    coverage: { linesTotal: 3, linesWithCost, linesEstimated: 1 },
});

function setup(rows: object[], options: { state?: string; visible?: string[] | null } = {}) {
    const query = vi.fn(async () => ({ state: options.state ?? 'OK', rows }));
    const adapter = new CounterpartyMarginAdapter(
        { query } as never,
        { visibleCustomerErpIds: async () => options.visible ?? null } as never,
        new CounterpartyMarginPort(),
    );
    return { adapter, query };
}

describe('counterparty margin', () => {
    it('adds the covered revenue, profit and coverage of the customers', async () => {
        const { adapter, query } = setup([row('100.10', '10.00'), row('200.20', '20.50')]);

        expect(await adapter.margin(ctx, request)).toEqual({
            revenue: '300.30',
            profit: '30.50',
            linesTotal: 6,
            linesWithCost: 4,
            linesEstimated: 2,
        });
        expect(query).toHaveBeenCalledWith(
            ctx,
            expect.objectContaining({
                counterpartyIds: ['a', 'b'],
                manufacturerIds: ['m1'],
                productCategoryIds: [],
            }),
        );
    });

    it('gives nothing for a row without profit, no line with a cost or a failed read', async () => {
        expect(
            await setup([row('1.00', '1.00'), row(null, null)]).adapter.margin(ctx, request),
        ).toBe(null);
        expect(await setup([row('0.00', '0.00', 0)]).adapter.margin(ctx, request)).toBe(null);
        expect(await setup([], { state: 'UNAVAILABLE' }).adapter.margin(ctx, request)).toBe(null);
    });

    it('reads nothing when the viewer scope would cut a customer', async () => {
        const { adapter, query } = setup([row('1.00', '1.00')], { visible: ['a'] });

        expect(await adapter.margin(ctx, request)).toBe(null);
        expect(query).not.toHaveBeenCalled();
    });
});
