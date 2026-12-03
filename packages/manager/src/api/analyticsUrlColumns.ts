import type { FilterColumn } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import type { OrderAnalyticsFilterKind, OrderAnalyticsGroupKind } from './generated/graphql';
import { buildEntityFilterColumns } from './orderAnalyticsFilter';
import { buildValueFilterColumns, VALUE_FILTER_KINDS } from './orderAnalyticsValueFilter';

// Columns for reading a link before the pickers' catalogs load: every group operator and value filter is accepted.
export function urlConditionColumns(
    keys: Record<string, OrderAnalyticsFilterKind>,
    report: string,
    groupKeys: Record<string, OrderAnalyticsGroupKind>,
    withValueFilters: boolean,
): FilterColumn[] {
    const entity = buildEntityFilterColumns(keys, report, Object.values(groupKeys), groupKeys);
    if (!withValueFilters) return entity;
    const stub = Object.fromEntries(
        Object.keys(VALUE_FILTER_KINDS).map(k => [k, [{ value: 'x', orderCount: 0 }]]),
    );
    return [...entity, ...buildValueFilterColumns(stub)];
}
