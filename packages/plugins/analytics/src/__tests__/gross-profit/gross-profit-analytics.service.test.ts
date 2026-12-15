import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GrossProfitAnalyticsService } from '../../gross-profit/gross-profit-analytics.service';
import type { GrossProfitInput } from '../../gross-profit/gross-profit-analytics.service';
import { emptyGrossProfitFilters } from '../../gross-profit/gross-profit.types';
import type { GrossProfitRow } from '../../gross-profit/gross-profit.types';
import { OrganizationSplitService } from '../../order-slices/organization-split.service';
import {
    newSliceCallBudget,
    MAX_SALES_CALLS_PER_READ,
} from '../../order-slices/order-slices.types';
import { OrderMetricsError } from '../../order-analytics/order-metrics.types';
import type { OrderMetricsErrorKind } from '../../order-analytics/order-metrics.types';

const ctx = {} as RequestContext;
const getGrossProfit = vi.fn();
const visibleCustomerErpIds = vi.fn();
const resolver = vi.fn();

const service = new GrossProfitAnalyticsService(
    { getGrossProfit } as never,
    { visibleCustomerErpIds } as never,
    { resolver } as never,
    { groups: async (_c: unknown, named: string[]) => [named] } as never,
);

const input = (over: Partial<GrossProfitInput> = {}): GrossProfitInput => ({
    ...emptyGrossProfitFilters(),
    from: new Date('2026-01-01T00:00:00Z'),
    to: new Date('2026-02-01T00:00:00Z'),
    counterpartyIds: ['c1', 'c2'],
    ...over,
});

const row = (over: Partial<GrossProfitRow> = {}): GrossProfitRow => ({
    periodStart: null,
    dimensionId: 'c1',
    currency: '643',
    revenueNet: '10.00',
    coveredRevenueNet: '8.00',
    cost: '5.00',
    grossProfit: '3.00',
    retroBonus: '1.00',
    coveredRetroBonus: '0.50',
    grossProfitBeforeRetroBonus: '3.50',
    discount: null,
    discountLinesUnknown: 0,
    coverage: { linesTotal: 2, linesWithCost: 1, linesEstimated: 0 },
    ...over,
});

const ids = (prefix: string, count: number): string[] =>
    Array.from({ length: count }, (_, i) => `${prefix}${i}`);

beforeEach(() => {
    vi.resetAllMocks();
    visibleCustomerErpIds.mockResolvedValue(null);
    resolver.mockResolvedValue((value: string) => (value === 'id-643' ? '643' : value));
    getGrossProfit.mockResolvedValue([row()]);
});

describe('GrossProfitAnalyticsService scope', () => {
    it('cuts the customers to the visible ones and marks the answer as limited', async () => {
        visibleCustomerErpIds.mockResolvedValue(['c2', 'c9']);

        const result = await service.query(ctx, input());

        expect(getGrossProfit).toHaveBeenCalledTimes(1);
        expect(getGrossProfit.mock.calls[0][0].counterpartyIds).toEqual(['c2']);
        expect(result.limitedToVisibleCustomers).toBe(true);
    });

    it('never calls the service when no asked customer is visible, nor with an empty list', async () => {
        visibleCustomerErpIds.mockResolvedValue(['c9']);
        const hidden = await service.query(ctx, input());
        visibleCustomerErpIds.mockResolvedValue(null);
        const none = await service.query(ctx, input({ counterpartyIds: [] }));

        expect(getGrossProfit).not.toHaveBeenCalled();
        expect(hidden).toEqual({ state: 'OK', rows: [], limitedToVisibleCustomers: true });
        expect(none).toEqual({ state: 'OK', rows: [], limitedToVisibleCustomers: false });
    });

    it('is not limited when the viewer sees every customer', async () => {
        expect((await service.query(ctx, input())).limitedToVisibleCustomers).toBe(false);
    });
});

describe('GrossProfitAnalyticsService parts', () => {
    it('sends every customer x product pair exactly once and adds the parts up', async () => {
        const customers = ids('c', 1500);
        const products = ids('p', 1200);
        const pairs = new Map<string, number>();
        getGrossProfit.mockImplementation(async (request: GrossProfitInput) => {
            expect(request.counterpartyIds.length).toBeLessThanOrEqual(1000);
            expect(request.productIds.length).toBeLessThanOrEqual(1000);
            for (const c of request.counterpartyIds)
                for (const p of request.productIds)
                    pairs.set(`${c}|${p}`, (pairs.get(`${c}|${p}`) ?? 0) + 1);
            return request.counterpartyIds.map(c => row({ dimensionId: c }));
        });

        const result = await service.query(
            ctx,
            input({ counterpartyIds: customers, productIds: products }),
        );

        expect(getGrossProfit).toHaveBeenCalledTimes(4);
        expect(pairs.size).toBe(1500 * 1200);
        expect([...pairs.values()].every(n => n === 1)).toBe(true);
        expect(result.rows).toHaveLength(1500);
        expect(result.rows[0]).toMatchObject({
            revenueNet: '20.00',
            grossProfit: '6.00',
            coverage: { linesTotal: 4, linesWithCost: 2 },
        });
    });

    it('sends one call without a product list', async () => {
        await service.query(ctx, input());

        expect(getGrossProfit).toHaveBeenCalledTimes(1);
        expect(getGrossProfit.mock.calls[0][0].productIds).toEqual([]);
    });
});

describe('GrossProfitAnalyticsService budget', () => {
    it('spends the shared budget per call and answers TOO_LARGE when it runs out', async () => {
        const budget = { remaining: 1, exceeded: false };

        const result = await service.query(ctx, input({ counterpartyIds: ids('c', 1500), budget }));

        expect(getGrossProfit).toHaveBeenCalledTimes(1);
        expect(budget).toEqual({ remaining: 0, exceeded: true });
        expect(result).toMatchObject({ state: 'TOO_LARGE', rows: [] });
    });

    it('leaves the unspent budget to the next query', async () => {
        const budget = { remaining: 3, exceeded: false };

        await service.query(ctx, input({ budget }));

        expect(budget).toEqual({ remaining: 2, exceeded: false });
    });
});

describe('GrossProfitAnalyticsService errors', () => {
    it.each<[OrderMetricsErrorKind, string]>([
        ['TOO_LARGE', 'TOO_LARGE'],
        ['NOT_CONFIGURED', 'NOT_CONFIGURED'],
        ['UNAVAILABLE', 'UNAVAILABLE'],
        ['TIMEOUT', 'UNAVAILABLE'],
    ])('maps %s to the state %s and no rows', async (kind, state) => {
        getGrossProfit.mockRejectedValue(new OrderMetricsError(kind, 'boom'));

        expect(await service.query(ctx, input())).toEqual({
            state,
            rows: [],
            limitedToVisibleCustomers: false,
        });
    });

    it('turns INVALID_ARGUMENT into a user input error and rethrows unknown errors', async () => {
        getGrossProfit.mockRejectedValueOnce(new OrderMetricsError('INVALID_ARGUMENT', 'bad'));
        await expect(service.query(ctx, input())).rejects.toBeInstanceOf(UserInputError);

        getGrossProfit.mockRejectedValueOnce(new Error('bug'));
        await expect(service.query(ctx, input())).rejects.toThrow('bug');
    });
});

describe('GrossProfitAnalyticsService merge', () => {
    it('makes a figure null when one part has no profit, never a partial sum', async () => {
        getGrossProfit
            .mockResolvedValueOnce([row()])
            .mockResolvedValueOnce([
                row({ grossProfit: null, cost: null, coveredRevenueNet: null }),
            ]);

        const result = await service.query(ctx, input({ counterpartyIds: ids('c', 1500) }));

        expect(result.rows).toHaveLength(1);
        expect(result.rows[0]).toMatchObject({
            revenueNet: '20.00',
            grossProfit: null,
            cost: null,
            coveredRevenueNet: null,
        });
    });

    it('merges rows of one customer whose currency ids resolve to one code, and keeps others apart', async () => {
        getGrossProfit.mockResolvedValue([
            row({ currency: '643' }),
            row({ currency: 'id-643' }),
            row({ currency: 'USD', grossProfit: null }),
        ]);

        const result = await service.query(ctx, input());

        expect(result.rows).toHaveLength(2);
        expect(result.rows.find(r => r.currency === '643')).toMatchObject({
            revenueNet: '20.00',
            grossProfit: '6.00',
        });
        expect(result.rows.find(r => r.currency === 'USD')?.grossProfit).toBeNull();
    });
});

describe('GrossProfitAnalyticsService organization groups', () => {
    const split = new GrossProfitAnalyticsService(
        { getGrossProfit } as never,
        { visibleCustomerErpIds } as never,
        { resolver } as never,
        { groups: async () => [['o1', 'o2'], ['o3']] } as never,
    );

    it('calls per group, adds the figures and coverage, and fails closed on a part error', async () => {
        const result = await split.query(ctx, input());

        expect(getGrossProfit.mock.calls.map(c => c[0].organizationIds)).toEqual([
            ['o1', 'o2'],
            ['o3'],
        ]);
        expect(result.rows).toHaveLength(1);
        expect(result.rows[0].revenueNet).toBe('20.00');
        expect(result.rows[0].coverage.linesTotal).toBe(4);

        getGrossProfit.mockReset();
        getGrossProfit.mockResolvedValueOnce([row()]).mockRejectedValueOnce(new Error('down'));
        await expect(split.query(ctx, input())).rejects.toThrow('down');
    });
});

describe('GrossProfitAnalyticsService with 22 organizations on the real budget', () => {
    const orgs = Array.from({ length: 22 }, (_, i) => ({
        erpId: `o${String(i).padStart(2, '0')}`,
    }));
    const real = new GrossProfitAnalyticsService(
        { getGrossProfit } as never,
        { visibleCustomerErpIds } as never,
        { resolver } as never,
        new OrganizationSplitService({
            getRepository: () => ({ find: async () => orgs }),
        } as never),
    );

    it('counts one read, not one per group, and succeeds', async () => {
        const result = await real.query(
            ctx,
            input({ budget: newSliceCallBudget(MAX_SALES_CALLS_PER_READ) }),
        );
        expect(result.state).toBe('OK');
        expect(getGrossProfit).toHaveBeenCalledTimes(8);
    });

    it('fails closed when one group fails', async () => {
        getGrossProfit.mockResolvedValueOnce([row()]).mockRejectedValueOnce(new Error('down'));
        await expect(real.query(ctx, input())).rejects.toThrow('down');
    });
});
