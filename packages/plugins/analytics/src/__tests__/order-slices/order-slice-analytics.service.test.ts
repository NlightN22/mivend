import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { OrderMetricsError } from '../../order-analytics/order-metrics.types';
import { OrderSliceAnalyticsService } from '../../order-slices/order-slice-analytics.service';
import type { OrderSliceAnalyticsInput } from '../../order-slices/order-slice-analytics.service';
import { OrganizationSplitService } from '../../order-slices/organization-split.service';
import {
    newSliceCallBudget,
    MAX_SALES_CALLS_PER_READ,
} from '../../order-slices/order-slices.types';
import type { SliceTurnoverRow } from '../../order-slices/order-slices.types';

const ctx = {} as RequestContext;
const getOrderTurnoverBySlices = vi.fn();
const visibleCustomerErpIds = vi.fn();
const visibleManagerErpIds = vi.fn();
const erpIds = vi.fn();
const service = new OrderSliceAnalyticsService(
    { getOrderTurnoverBySlices } as never,
    { visibleCustomerErpIds, visibleManagerErpIds } as never,
    { resolver: async () => (v: string) => v } as never,
    { erpIds } as never,
    { groups: async (_c: unknown, named: string[]) => [named] } as never,
);

const row = (sliceId: string, amount: string): SliceTurnoverRow => ({
    sliceId,
    periodStart: null,
    currency: 'RUB',
    orderCount: 1,
    productQuantity: '1.000',
    productAmount: amount,
    linesWithoutAmount: 0,
});
const input = (
    slices: Array<{ sliceId: string; customerIds: string[] }>,
): OrderSliceAnalyticsInput => ({
    from: new Date('2026-01-01T00:00:00Z'),
    to: new Date('2026-02-01T00:00:00Z'),
    slices,
});

beforeEach(() => {
    getOrderTurnoverBySlices.mockReset();
    visibleCustomerErpIds.mockReset().mockResolvedValue(null);
    visibleManagerErpIds.mockReset().mockResolvedValue(null);
});

describe('OrderSliceAnalyticsService', () => {
    it('splits 170 slices into calls of at most 80 and merges the rows', async () => {
        getOrderTurnoverBySlices.mockImplementation(
            async (req: { slices: Array<{ sliceId: string }> }) =>
                req.slices.map(s => row(s.sliceId, '10.00')),
        );
        const slices = Array.from({ length: 170 }, (_, i) => ({
            sliceId: `s${i}`,
            customerIds: ['c1'],
        }));
        const result = await service.query(ctx, input(slices));
        expect(getOrderTurnoverBySlices).toHaveBeenCalledTimes(3);
        expect(result.state).toBe('OK');
        expect(result.rows.map(r => r.sliceId)).toEqual(slices.map(s => s.sliceId));
    });

    it('sums the chunks of one big slice exactly and echoes the caller id', async () => {
        getOrderTurnoverBySlices.mockImplementation(
            async (req: { slices: Array<{ sliceId: string }> }) =>
                req.slices.map(s => row(s.sliceId, '0.10')),
        );
        const customerIds = Array.from({ length: 25_000 }, (_, i) => `c${i}`);
        const result = await service.query(ctx, input([{ sliceId: 'big', customerIds }]));
        expect(result.rows).toHaveLength(1);
        expect(result.rows[0]).toMatchObject({
            sliceId: 'big',
            productAmount: '0.30',
            orderCount: 3,
        });
    });

    it('cuts the customers to the visible ones and drops a slice with none', async () => {
        visibleCustomerErpIds.mockResolvedValue(['c1']);
        getOrderTurnoverBySlices.mockResolvedValue([]);
        const result = await service.query(
            ctx,
            input([
                { sliceId: 'a', customerIds: ['c1', 'c2'] },
                { sliceId: 'b', customerIds: ['c2'] },
            ]),
        );
        const sent = getOrderTurnoverBySlices.mock.calls[0][0].slices;
        expect(sent).toHaveLength(1);
        expect(sent[0].customerIds).toEqual(['c1']);
        expect(result.limitedToVisibleCustomers).toBe(true);
    });

    it('retries ABORTED a bounded number of times', async () => {
        const aborted = new OrderMetricsError('ABORTED', 'x');
        getOrderTurnoverBySlices
            .mockRejectedValueOnce(aborted)
            .mockResolvedValueOnce([row('a', '1.00')]);
        const ok = await service.query(ctx, input([{ sliceId: 'a', customerIds: ['c1'] }]));
        expect(ok.state).toBe('OK');
        getOrderTurnoverBySlices.mockReset().mockRejectedValue(aborted);
        const failed = await service.query(ctx, input([{ sliceId: 'a', customerIds: ['c1'] }]));
        expect(getOrderTurnoverBySlices).toHaveBeenCalledTimes(3);
        expect(failed.state).toBe('UNAVAILABLE');
    });

    it('maps the errors to states and never returns part of the rows', async () => {
        getOrderTurnoverBySlices
            .mockResolvedValueOnce(Array.from({ length: 1 }, () => row('s0', '1.00')))
            .mockRejectedValueOnce(new OrderMetricsError('TOO_LARGE', 'x'));
        const slices = Array.from({ length: 100 }, (_, i) => ({
            sliceId: `s${i}`,
            customerIds: ['c1'],
        }));
        const result = await service.query(ctx, input(slices));
        expect(result).toEqual({ state: 'TOO_LARGE', rows: [], limitedToVisibleCustomers: false });
        getOrderTurnoverBySlices
            .mockReset()
            .mockRejectedValue(new OrderMetricsError('NOT_CONFIGURED', 'x'));
        expect(
            (await service.query(ctx, input([{ sliceId: 'a', customerIds: ['c1'] }]))).state,
        ).toBe('NOT_CONFIGURED');
        getOrderTurnoverBySlices
            .mockReset()
            .mockRejectedValue(new OrderMetricsError('INVALID_ARGUMENT', 'x'));
        await expect(
            service.query(ctx, input([{ sliceId: 'a', customerIds: ['c1'] }])),
        ).rejects.toThrow(UserInputError);
    });

    it('rejects duplicate slice ids', async () => {
        await expect(
            service.query(
                ctx,
                input([
                    { sliceId: 'a', customerIds: ['c1'] },
                    { sliceId: 'a', customerIds: ['c2'] },
                ]),
            ),
        ).rejects.toThrow(UserInputError);
    });

    it('spends one shared call budget over several queries and answers too large past it', async () => {
        getOrderTurnoverBySlices.mockResolvedValue([]);
        const budget = { remaining: 2, exceeded: false };
        const one = (): OrderSliceAnalyticsInput => input([{ sliceId: 'a', customerIds: ['c1'] }]);
        expect((await service.query(ctx, { ...one(), budget })).state).toBe('OK');
        expect((await service.query(ctx, { ...one(), budget })).state).toBe('OK');
        const third = await service.query(ctx, { ...one(), budget });
        expect(third).toEqual({ state: 'TOO_LARGE', rows: [], limitedToVisibleCustomers: false });
        expect(budget.exceeded).toBe(true);
        expect(getOrderTurnoverBySlices).toHaveBeenCalledTimes(2);
    });

    it('reads the visible customers once for a shared scope', async () => {
        visibleCustomerErpIds.mockResolvedValue(['c1']);
        getOrderTurnoverBySlices.mockResolvedValue([]);
        const scope = await service.visibleScope(ctx);
        for (let i = 0; i < 3; i += 1) {
            await service.query(ctx, { ...input([{ sliceId: 'a', customerIds: ['c1'] }]), scope });
        }
        expect(visibleCustomerErpIds).toHaveBeenCalledTimes(1);
    });
});

describe('OrderSliceAnalyticsService groups', () => {
    it('keeps the viewer cut on a slice with customer groups', async () => {
        visibleCustomerErpIds.mockResolvedValue(['c1']);
        getOrderTurnoverBySlices.mockResolvedValue([]);
        await service.query(ctx, {
            ...input([]),
            slices: [
                { sliceId: 'a', customerIds: ['c1', 'c2'], customerGroupIds: ['g'] },
                { sliceId: 'b', customerIds: ['c2'], customerGroupIds: ['g'] },
            ],
        });
        const sent = getOrderTurnoverBySlices.mock.calls[0][0].slices;
        expect(sent).toHaveLength(1);
        expect(sent[0]).toMatchObject({ customerIds: ['c1'], customerGroupIds: ['g'] });
    });

    const filters = [
        { kind: 'PRODUCT_CATEGORY' as const, ids: ['1'] },
        { kind: 'CUSTOMER_GROUP' as const, ids: ['2'] },
    ];

    it('translates the group ids and marks a filter that resolves to nothing as empty', async () => {
        erpIds.mockImplementation(async (_c: unknown, kind: string) => [`erp-${kind}`]);
        expect(await service.resolveGroups(ctx, filters)).toEqual({
            state: 'OK',
            productCategoryIds: ['erp-PRODUCT_CATEGORY'],
            customerGroupIds: ['erp-CUSTOMER_GROUP'],
            empty: false,
        });
        erpIds.mockImplementation(async (_c: unknown, kind: string) =>
            kind === 'CUSTOMER_GROUP' ? [] : ['x'],
        );
        expect(await service.resolveGroups(ctx, filters)).toMatchObject({ empty: true });
        expect(
            await service.resolveGroups(ctx, [{ kind: 'CUSTOMER_GROUP', ids: [] }]),
        ).toMatchObject({ empty: true });
    });

    it('answers too large over the cap of the order report', async () => {
        const many = Array.from({ length: 1001 }, (_, i) => String(i));
        expect(await service.resolveGroups(ctx, [{ kind: 'CUSTOMER_GROUP', ids: many }])).toEqual({
            state: 'TOO_LARGE',
        });
    });
});

describe('OrderSliceAnalyticsService manager slices', () => {
    const byManager = (sliceId: string, managers: string[]) => ({
        sliceId,
        customerIds: [] as string[],
        counterpartyAnyManagerIds: managers,
    });
    const sentSlices = () => getOrderTurnoverBySlices.mock.calls[0][0].slices;

    it('sends a slice of managers alone for an unrestricted viewer', async () => {
        getOrderTurnoverBySlices.mockResolvedValue([]);
        await service.query(ctx, input([byManager('a', ['m1'])]));
        expect(sentSlices()[0]).toMatchObject({
            customerIds: [],
            counterpartyAnyManagerIds: ['m1'],
        });
    });

    it('narrows it to the visible customers and managers', async () => {
        visibleCustomerErpIds.mockResolvedValue(['c1', 'c2']);
        visibleManagerErpIds.mockResolvedValue(['m1']);
        getOrderTurnoverBySlices.mockResolvedValue([]);
        await service.query(ctx, input([byManager('a', ['m1', 'm2']), byManager('b', ['m2'])]));
        expect(sentSlices()).toHaveLength(1);
        expect(sentSlices()[0]).toMatchObject({
            customerIds: ['c1', 'c2'],
            counterpartyAnyManagerIds: ['m1'],
        });
    });

    it('sends nothing, never a wider slice, to a viewer without a visible customer', async () => {
        visibleCustomerErpIds.mockResolvedValue([]);
        const result = await service.query(ctx, input([byManager('a', ['m1'])]));
        expect(getOrderTurnoverBySlices).not.toHaveBeenCalled();
        expect(result).toMatchObject({ state: 'OK', rows: [], limitedToVisibleCustomers: true });
    });
});

describe('OrderSliceAnalyticsService sales basis', () => {
    it('asks without organizations and gives no document count, unlike the orders basis', async () => {
        getOrderTurnoverBySlices.mockImplementation(async () => [row('w0', '0.10')]);
        const one = input([{ sliceId: 'a', customerIds: ['c1'] }]);
        const sales = await service.query(ctx, { ...one, basis: 'SALES' });
        expect(getOrderTurnoverBySlices.mock.calls[0][0].organizationIds).toEqual([]);
        expect(sales.rows[0]).toMatchObject({ productAmount: '0.10', orderCount: null });
        expect((await service.query(ctx, one)).rows[0].orderCount).toBe(1);
    });
});

describe('SALES basis without organizations', () => {
    it('calls per organization group, sums the rows and fails closed on a part error', async () => {
        const split = new OrderSliceAnalyticsService(
            { getOrderTurnoverBySlices } as never,
            { visibleCustomerErpIds, visibleManagerErpIds } as never,
            { resolver: async () => (v: string) => v } as never,
            { erpIds } as never,
            { groups: async () => [['o1', 'o2', 'o3'], ['o4']] } as never,
        );
        visibleCustomerErpIds.mockResolvedValue(null);
        visibleManagerErpIds.mockResolvedValue(null);
        getOrderTurnoverBySlices.mockReset();
        getOrderTurnoverBySlices.mockResolvedValue([row('s1', '10.00')]);
        const input = {
            from: new Date('2026-01-01T00:00:00Z'),
            to: new Date('2026-02-01T00:00:00Z'),
            basis: 'SALES' as const,
            organizationIds: [],
            slices: [{ sliceId: 's1', customerIds: ['c1'] }],
        };

        const ok = await split.query(ctx, input);
        expect(getOrderTurnoverBySlices.mock.calls.map(c => c[0].organizationIds)).toEqual([
            ['o1', 'o2', 'o3'],
            ['o4'],
        ]);
        expect(ok.rows).toHaveLength(1);
        expect(ok.rows[0].productAmount).toBe('20.00');

        getOrderTurnoverBySlices.mockReset();
        getOrderTurnoverBySlices
            .mockResolvedValueOnce([row('s1', '10.00')])
            .mockRejectedValueOnce(new Error('down'));
        await expect(split.query(ctx, input)).rejects.toThrow('down');
    });
});

describe('SALES basis with 22 organizations on the real budget', () => {
    it('counts reads, not groups, and succeeds', async () => {
        const orgs = Array.from({ length: 22 }, (_, i) => ({
            erpId: `o${String(i).padStart(2, '0')}`,
        }));
        const split = new OrganizationSplitService({
            getRepository: () => ({ find: async () => orgs }),
        } as never);
        const svc = new OrderSliceAnalyticsService(
            { getOrderTurnoverBySlices } as never,
            { visibleCustomerErpIds, visibleManagerErpIds } as never,
            { resolver: async () => (v: string) => v } as never,
            { erpIds } as never,
            split,
        );
        visibleCustomerErpIds.mockResolvedValue(null);
        visibleManagerErpIds.mockResolvedValue(null);
        getOrderTurnoverBySlices.mockReset();
        getOrderTurnoverBySlices.mockResolvedValue([row('s1', '1.00')]);
        const result = await svc.query(ctx, {
            from: new Date('2026-01-01T00:00:00Z'),
            to: new Date('2026-02-01T00:00:00Z'),
            basis: 'SALES',
            organizationIds: [],
            slices: [{ sliceId: 's1', customerIds: ['c1'] }],
            budget: newSliceCallBudget(MAX_SALES_CALLS_PER_READ),
        });
        expect(result.state).toBe('OK');
        expect(getOrderTurnoverBySlices).toHaveBeenCalledTimes(8);
    });
});
