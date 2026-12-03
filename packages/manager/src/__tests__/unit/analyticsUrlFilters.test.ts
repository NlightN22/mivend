import { describe, expect, it } from 'vitest';
import {
    conditionsFromUrl,
    conditionsToUrl,
    CONDITIONS_URL_DEFAULTS,
    type AliasQuery,
} from '../../api/analyticsUrlFilters';
import { urlConditionColumns } from '../../api/analyticsUrlColumns';
import { ENTITY_FILTER_KEYS, ORDER_GROUP_KEYS } from '../../api/orderAnalyticsFilter';

const columns = urlConditionColumns(ENTITY_FILTER_KEYS, 'orders', ORDER_GROUP_KEYS, true);
const read = (query: AliasQuery, conditions = '') =>
    conditionsFromUrl({ ...CONDITIONS_URL_DEFAULTS, conditions }, query, columns);

describe('analytics URL filters', () => {
    it('round-trips conditions and the main manager flag', () => {
        const conditions = [
            { columnKey: 'customer', operator: 'in' as const, value: ['A, B', '50%'] },
            { columnKey: 'product', operator: 'notIn' as const, value: ['P'] },
        ];
        const back = conditionsToUrl(conditions, true);
        expect(back.mainManager).toBe('1');
        expect(read({}, back.conditions)).toEqual(conditions);
    });

    it('omits empty values', () => {
        expect(conditionsToUrl([], false)).toEqual(CONDITIONS_URL_DEFAULTS);
    });

    it('keeps a comma and a literal percent inside one name', () => {
        expect(read({ customers: 'Acme, Ltd', brands: '100%' })).toEqual([
            { columnKey: 'customer', operator: 'in', value: ['Acme, Ltd'] },
            { columnKey: 'manufacturer', operator: 'in', value: ['100%'] },
        ]);
    });

    it('reads repeated params as a list and skips empty values', () => {
        expect(read({ products: ['A', '', ' B '] })).toEqual([
            { columnKey: 'product', operator: 'in', value: ['A', 'B'] },
        ]);
        expect(read({ customers: '', brands: null })).toEqual([]);
    });

    it('merges a shortcut into the same column in-condition without repeating names', () => {
        expect(read({ customers: ['A', 'B'] }, 'customer:in:B')).toEqual([
            { columnKey: 'customer', operator: 'in', value: ['B', 'A'] },
        ]);
    });

    it('ignores unknown columns, operators and malformed condition text', () => {
        expect(read({}, 'nope:in:x;customer:bogus:x;customer:in:%E0%A4%A')).toEqual([]);
    });
});
