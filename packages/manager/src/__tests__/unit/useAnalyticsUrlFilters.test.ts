import { describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import type { FilterCondition } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterBuilderTypes';

const route = vi.hoisted(() => ({ query: {} as Record<string, unknown> }));
const replace = vi.hoisted(() => vi.fn());
vi.mock('vue-router', () => ({
    useRoute: () => route,
    useRouter: () => ({ replace, push: vi.fn() }),
}));

import { useAnalyticsUrlFilters } from '../../composables/useAnalyticsUrlFilters';
import { urlConditionColumns } from '../../api/analyticsUrlColumns';
import { ENTITY_FILTER_KEYS, ORDER_GROUP_KEYS } from '../../api/orderAnalyticsFilter';

const columns = urlConditionColumns(ENTITY_FILTER_KEYS, 'orders', ORDER_GROUP_KEYS, true);

function mount(query: Record<string, unknown>, prefix?: string) {
    route.query = query;
    replace.mockClear();
    const filters = ref({ from: '2026-01-01', to: '2026-01-31' });
    const conditions = ref<FilterCondition[]>([]);
    const mainManagerOnly = ref(false);
    useAnalyticsUrlFilters({ filters, conditions, mainManagerOnly, columns, prefix });
    return { filters, conditions, mainManagerOnly };
}

describe('useAnalyticsUrlFilters', () => {
    it('lets the URL win over defaults on mount', () => {
        const s = mount({ from: '2026-02-01', customers: 'A', mainManager: '1' });
        expect(s.filters.value.from).toBe('2026-02-01');
        expect(s.filters.value.to).toBe('2026-01-31');
        expect(s.conditions.value).toEqual([
            { columnKey: 'customer', operator: 'in', value: ['A'] },
        ]);
        expect(s.mainManagerOnly.value).toBe(true);
    });

    it('writes a change with replace and keeps foreign keys', async () => {
        const s = mount({ tab: 'x' });
        s.conditions.value = [{ columnKey: 'product', operator: 'in', value: ['P'] }];
        await nextTick();
        expect(replace).toHaveBeenCalledWith({
            query: expect.objectContaining({ tab: 'x', conditions: 'product:in:P' }),
        });
    });

    it('isolates a prefixed report from unprefixed keys', () => {
        const s = mount({ customers: 'A', p_customers: 'B', p_from: '2026-03-01' }, 'p_');
        expect(s.conditions.value).toEqual([
            { columnKey: 'customer', operator: 'in', value: ['B'] },
        ]);
        expect(s.filters.value.from).toBe('2026-03-01');
    });

    it.each([['A'], [['A', 'B']]])('drops the shortcut %j from the written query', async value => {
        const s = mount({ customers: value, tab: 'x' });
        s.mainManagerOnly.value = true;
        await nextTick();
        const query = replace.mock.calls[0][0].query;
        expect(query).not.toHaveProperty('customers');
        expect(query).toMatchObject({ tab: 'x', mainManager: '1' });
        expect(query.conditions).toContain('customer:in:');
    });

    it('leaves no shortcut behind after the condition is removed', async () => {
        const s = mount({ customers: 'A' });
        s.conditions.value = [];
        await nextTick();
        expect(replace.mock.calls[0][0].query).toEqual({});
    });
});
