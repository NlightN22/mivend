import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import {
    DEFAULT_SALES_PLANS_SORT,
    type SalesPlansSort,
    type SalesPlansSortField,
} from '../../api/salesPlansList';

type SortState = { field: string; order: 1 | -1 }[];

export function sortToState(sort: SalesPlansSort, columns: AdvancedDataTableColumn[]): SortState {
    const column = columns.find(c => c.sortField === sort.field);
    return column ? [{ field: column.field, order: sort.dir === 'ASC' ? 1 : -1 }] : [];
}

export function sortFromState(
    state: SortState,
    columns: AdvancedDataTableColumn[],
): SalesPlansSort {
    const first = state[0];
    const column = first && columns.find(c => c.field === first.field);
    if (!first || !column?.sortField) return { ...DEFAULT_SALES_PLANS_SORT };
    return {
        field: column.sortField as SalesPlansSortField,
        dir: first.order === 1 ? 'ASC' : 'DESC',
    };
}
