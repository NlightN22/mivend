import { describe, expect, it } from 'vitest';
import {
    conditionsFromUrl,
    conditionsToUrl,
    CONDITIONS_URL_DEFAULTS,
} from '../../api/analyticsUrlFilters';
import { urlConditionColumns } from '../../api/analyticsUrlColumns';
import { ENTITY_FILTER_KEYS, ORDER_GROUP_KEYS } from '../../api/orderAnalyticsFilter';

const columns = urlConditionColumns(ENTITY_FILTER_KEYS, 'orders', ORDER_GROUP_KEYS, true);
const url = (patch: Partial<typeof CONDITIONS_URL_DEFAULTS>) => ({
    ...CONDITIONS_URL_DEFAULTS,
    ...patch,
});

describe('analytics URL filters', () => {
    it('round-trips conditions and the main manager flag', () => {
        const conditions = [
            { columnKey: 'customer', operator: 'in' as const, value: ['A, B', 'C'] },
            { columnKey: 'product', operator: 'notIn' as const, value: ['P'] },
        ];
        const back = conditionsToUrl(conditions, true);
        expect(back.mainManager).toBe('1');
        expect(conditionsFromUrl(back, columns)).toEqual(conditions);
    });

    it('omits empty values', () => {
        expect(conditionsToUrl([], false)).toEqual(CONDITIONS_URL_DEFAULTS);
    });

    it('reads the friendly params as is-one-of conditions', () => {
        expect(
            conditionsFromUrl(
                url({ customers: 'Acme%20Ltd,B', brands: 'Brand', products: 'Bolt' }),
                columns,
            ),
        ).toEqual([
            { columnKey: 'customer', operator: 'in', value: ['Acme Ltd', 'B'] },
            { columnKey: 'manufacturer', operator: 'in', value: ['Brand'] },
            { columnKey: 'product', operator: 'in', value: ['Bolt'] },
        ]);
    });

    it('ignores unknown columns, operators and malformed text', () => {
        expect(
            conditionsFromUrl(
                url({ conditions: 'nope:in:x;customer:bogus:x;customer:in:%E0%A4%A' }),
                columns,
            ),
        ).toEqual([]);
        expect(conditionsFromUrl(url({ customers: '%E0%A4%A' }), columns)).toEqual([]);
    });
});
