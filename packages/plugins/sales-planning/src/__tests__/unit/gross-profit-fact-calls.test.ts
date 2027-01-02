import { GrossProfitAnalyticsService, newSliceCallBudget } from '@mivend/plugin-analytics';
import { MAX_SALES_CALLS_PER_READ } from '@mivend/plugin-analytics';
import { describe, expect, it, vi } from 'vitest';

import { GrossProfitFactService, type GrossProfitRead } from '../../gross-profit-fact.service';

const partners = [1, 2, 3].map(i => `00000000-0000-4000-8000-00000000000${i}|c${i}`);

const analyticsRow = (id: string): object => ({
    periodStart: null,
    dimensionId: id,
    currency: '643',
    revenueNet: '100.00',
    coveredRevenueNet: '100.00',
    cost: '60.00',
    grossProfit: '40.00',
    coverage: { linesTotal: 1, linesWithCost: 1, linesEstimated: 0 },
});

function harness(): { service: GrossProfitFactService; calls: Array<Record<string, unknown>> } {
    const calls: Array<Record<string, unknown>> = [];
    const client = {
        getGrossProfit: vi.fn(async (request: Record<string, unknown>) => {
            calls.push(request);
            return (request.counterpartyIds as string[]).map(analyticsRow);
        }),
    };
    const profit = new GrossProfitAnalyticsService(
        client as never,
        { visibleCustomerErpIds: async () => null } as never,
        { resolver: async () => (code: string) => code } as never,
    );
    const slices = {
        resolveGroups: async () => ({
            state: 'OK',
            productCategoryIds: [],
            customerGroupIds: [],
            empty: false,
        }),
    };
    return { service: new GrossProfitFactService(profit, slices as never), calls };
}

const read = (budget = newSliceCallBudget(MAX_SALES_CALLS_PER_READ)): GrossProfitRead => ({
    lines: [{ id: 1, parentLineId: null, kind: 'partner', subjectId: 'p1' }] as never,
    plans: [
        {
            segment: { from: '2026-12-01', to: '2026-12-31', members: {} },
            filters: {
                manufacturerIds: [],
                organizationIds: [],
                groupFilters: [],
                lineMode: false,
                productRules: null,
            },
            selection: null,
            conditionWindows: null,
        },
    ],
    customerIds: partners,
    member: new Map(partners.map(p => [p, [{ from: '2026-12-01', to: null }]])),
    territory: true,
    timeZone: 'UTC',
    budget,
});

describe('gross profit fact calls', () => {
    it('reads three members joined on one date with the unheld days extension in one call', async () => {
        const { service, calls } = harness();
        const budget = newSliceCallBudget(MAX_SALES_CALLS_PER_READ);

        await service.outcomes({} as never, read(budget));

        expect(calls).toHaveLength(1);
        expect(calls[0].counterpartyIds).toEqual(['c1', 'c2', 'c3']);
        expect(calls[0].organizationIds).toEqual([]);
        expect(budget.remaining).toBe(MAX_SALES_CALLS_PER_READ - 1);
        expect(budget.exceeded).toBe(false);
    });

    it('still fails closed with no figure when the windows exceed the budget', async () => {
        const { service } = harness();
        const many = read(newSliceCallBudget(1));
        many.member = new Map(
            partners.map((p, i) => [p, [{ from: `2026-12-0${i + 1}`, to: null }]]),
        );

        const outcome = await service.outcomes({} as never, many);

        expect(outcome(1)).toMatchObject({ fact: null, reason: 'fact request too large' });
    });
});
