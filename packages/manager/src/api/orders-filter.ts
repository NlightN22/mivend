import {
    toVendureFilter,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { ALL_COLUMNS } from '../components/orders/ordersColumns';
import { tradingPointFilterColumn } from './documentFilterExtras';

export const ORDERS_EXTRA_FILTER_COLUMNS = [tradingPointFilterColumn()];
export const ORDERS_FILTER_COLUMNS = [
    ...toFilterColumns(ALL_COLUMNS),
    ...ORDERS_EXTRA_FILTER_COLUMNS,
];

// Both filters hold at once: disjoint fields merge, a clash goes through `_and`.
export function mergeFilters(
    base: Record<string, unknown>,
    extra: Record<string, unknown>,
): Record<string, unknown> {
    const merged = { ...base };
    const andList = Array.isArray(merged._and) ? [...(merged._and as unknown[])] : [];
    for (const [field, operators] of Object.entries(extra)) {
        if (field === '_and') andList.push(...(operators as unknown[]));
        else if (field in merged) andList.push({ [field]: operators });
        else merged[field] = operators;
    }
    if (andList.length) merged._and = andList;
    return merged;
}

export function conditionsToOrdersFilter(conditions: FilterCondition[]): Record<string, unknown> {
    return toVendureFilter(conditions, ORDERS_FILTER_COLUMNS);
}

// A pinned manager (the manager card) overrides the builder's own manager condition.
export function withoutManagerCondition(conditions: FilterCondition[]): FilterCondition[] {
    return conditions.filter(c => c.columnKey !== 'manager');
}

// The server has no regex operator, so a stored starts/ends-with on the number now reads as contains.
export function upgradeStoredConditions(raw: unknown): unknown {
    if (!Array.isArray(raw)) return raw;
    return raw.map(item => {
        const c = item as Record<string, unknown> | null;
        const legacy =
            c?.columnKey === 'code' && (c.operator === 'startsWith' || c.operator === 'endsWith');
        return legacy ? { ...c, operator: 'contains' } : item;
    });
}
