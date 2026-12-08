import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import {
    DEFAULT_CREDIT_TERM_SORT,
    type CreditTermSort,
    type CreditTermSortField,
} from '../../api/creditTermList';

type SortState = { field: string; order: 1 | -1 }[];

export function sortToState(sort: CreditTermSort, columns: AdvancedDataTableColumn[]): SortState {
    const column = columns.find(c => c.sortField === sort.field);
    return column ? [{ field: column.field, order: sort.dir === 'ASC' ? 1 : -1 }] : [];
}

export function sortFromState(
    state: SortState,
    columns: AdvancedDataTableColumn[],
): CreditTermSort {
    const first = state[0];
    const column = first && columns.find(c => c.field === first.field);
    if (!first || !column?.sortField) return { ...DEFAULT_CREDIT_TERM_SORT };
    return {
        field: column.sortField as CreditTermSortField,
        dir: first.order === 1 ? 'ASC' : 'DESC',
    };
}
