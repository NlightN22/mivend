import { beforeEach, describe, expect, it, vi } from 'vitest';

const adminApi = vi.fn();
vi.mock('../../api/client', () => ({ adminApi: (...a: unknown[]) => adminApi(...a) }));

import type { OrdersViewCountsQueryVariables } from '../../api/generated/graphql';
import { BLANK_ORDERS_FILTERS, ORDERS_VIEWS } from '../../api/orders-list';
import { countsQueryVariables, fetchOrdersViewCounts } from '../../api/orders-counts';

const NOW = new Date('2026-11-07T12:00:00Z');
const filterOf = (vars: OrdersViewCountsQueryVariables, key: string): unknown =>
    [vars.filters].flat().find(f => f.key === key)?.filter;

describe('fetchOrdersViewCounts', () => {
    beforeEach(() => {
        adminApi.mockReset();
        adminApi.mockResolvedValue({
            visibleOrdersCounts: [
                { key: 'all', count: 100 },
                { key: 'awaiting-confirmation', count: 7 },
                { key: 'processing', count: 2 },
                { key: 'awaiting-shipment', count: 5 },
                { key: 'rejected-by-erp', count: 1 },
                { key: 'reservation-failed', count: 3 },
                { key: 'erp-requirements', count: 4 },
                { key: 'overdue', count: 6 },
            ],
        });
    });

    it('asks every chip filter from the list builder in one request and maps the counts', async () => {
        const result = await fetchOrdersViewCounts(
            BLANK_ORDERS_FILTERS,
            'customer-123',
            ['REJECTED'],
            NOW,
        );
        expect(adminApi).toHaveBeenCalledTimes(1);
        const vars = adminApi.mock.calls[0][1];
        expect(vars.customerId).toBe('customer-123');
        expect(vars.filters.map((f: { key: string }) => f.key).sort()).toEqual(
            [...ORDERS_VIEWS.map(v => v.key)].sort(),
        );
        expect(filterOf(vars, 'awaiting-confirmation')).toEqual({
            reservationState: { eq: 'AWAITING_CONFIRMATION' },
        });
        expect(filterOf(vars, 'processing')).toEqual({ state: { eq: 'PaymentAuthorized' } });
        expect(filterOf(vars, 'rejected-by-erp')).toEqual({ erpStatus: { in: ['REJECTED'] } });
        expect(filterOf(vars, 'overdue')).toMatchObject({ state: { eq: 'PaymentSettled' } });
        expect(result.counts['awaiting-confirmation']).toBe(7);
        expect(result.counts.all).toBe(100);
        expect(result.counts.overdue).toBe(6);
    });

    it('sends no filter for the All chip when nothing is selected', async () => {
        await fetchOrdersViewCounts(BLANK_ORDERS_FILTERS, undefined, [], NOW);
        const all = adminApi.mock.calls[0][1].filters.find((f: { key: string }) => f.key === 'all');
        expect(all).toEqual({ key: 'all' });
    });
});

describe('countsQueryVariables', () => {
    const conditions = [{ columnKey: 'total', operator: 'gt' as const, value: '10' }];
    const withFilters = {
        ...BLANK_ORDERS_FILTERS,
        search: '1001',
        view: 'processing' as const,
        conditions,
    };

    it('applies search and conditions to every chip, including All', () => {
        const vars = countsQueryVariables(withFilters, undefined, ['REJECTED'], NOW);
        expect(vars.search).toBe('1001');
        expect(filterOf(vars, 'all')).toEqual({ totalWithTax: { gt: 1000 } });
        expect(filterOf(vars, 'awaiting-shipment')).toEqual({
            totalWithTax: { gt: 1000 },
            state: { eq: 'PaymentSettled' },
        });
        expect(filterOf(vars, 'rejected-by-erp')).toEqual({
            totalWithTax: { gt: 1000 },
            erpStatus: { in: ['REJECTED'] },
        });
    });

    it('lets a chip replace the selected view instead of stacking with it', () => {
        const vars = countsQueryVariables(withFilters, undefined, [], NOW);
        expect(filterOf(vars, 'awaiting-shipment')).not.toHaveProperty('_and');
        expect(filterOf(vars, 'awaiting-shipment')).toMatchObject({
            state: { eq: 'PaymentSettled' },
        });
        expect(filterOf(vars, 'processing')).toEqual({
            totalWithTax: { gt: 1000 },
            state: { eq: 'PaymentAuthorized' },
        });
    });

    it('keeps the builder manager condition in every chip filter', () => {
        const vars = countsQueryVariables(
            {
                ...BLANK_ORDERS_FILTERS,
                conditions: [{ columnKey: 'manager', operator: 'in', value: ['manager-1'] }],
            },
            undefined,
            [],
            NOW,
        );
        expect(vars.managerId).toBeUndefined();
        expect(filterOf(vars, 'all')).toEqual({ assignedManagerId: { in: ['manager-1'] } });
    });

    it('lets the pinned manager override the builder manager condition', () => {
        const vars = countsQueryVariables(
            {
                ...BLANK_ORDERS_FILTERS,
                conditions: [{ columnKey: 'manager', operator: 'in', value: ['manager-1'] }],
            },
            undefined,
            [],
            NOW,
            'manager-2',
        );
        expect(vars.managerId).toBe('manager-2');
        expect(filterOf(vars, 'all')).toBeUndefined();
    });
});
