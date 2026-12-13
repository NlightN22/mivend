import { watch, type Ref } from 'vue';
import {
    useDataTableState,
    type AdvancedDataTableColumn,
    type DataTableState,
} from '@mivend/ui-kit';
import type { RegisterFilters } from '../api/rebateRegister';
import { BLANK_REGISTER_FILTERS } from '../api/rebateRegister';
import type { TableViewState } from './tableViewState';
import { sortFromState, sortToState } from './useCardTabTable';
import type { RegisterListState, RegisterSort } from './useRebateRegisterList';

export interface RegisterTableState {
    tableState: Ref<DataTableState<{ [key: string]: unknown; search: string }>>;
    update: (next: Partial<RegisterFilters>) => void;
    captureView: () => TableViewState;
    applyView: (state: TableViewState) => void;
}

// Keeps the table's own state (search box, sort, page size) and the URL-backed list state in step.
export function useRegisterTableState<T>(
    storageKey: string,
    list: RegisterListState<T>,
    columns: AdvancedDataTableColumn[],
    defaultSort: RegisterSort,
): RegisterTableState {
    const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
        storageKey,
        {
            columnOrder: columns.map(c => c.field),
            columnWidths: Object.fromEntries(columns.map(c => [c.field, c.width])),
            hiddenColumns: [],
            sort: sortToState(list.sort.value, columns),
            filters: { search: list.filters.value.search },
            pageSize: list.pageSize.value,
        },
        {
            columns,
            allowedFilterKeys: [],
            externallyOwned: { pageSize: true, filterKeys: ['search'] },
        },
    );
    tableState.value.sort = sortToState(list.sort.value, columns);

    function update(next: Partial<RegisterFilters>): void {
        list.filters.value = { ...list.filters.value, ...next };
    }
    watch(
        () => tableState.value.filters.search,
        search => {
            if (search !== list.filters.value.search) update({ search: String(search) });
        },
    );
    watch(
        () => list.filters.value.search,
        search => {
            if (search !== tableState.value.filters.search)
                tableState.value.filters.search = search;
        },
    );
    watch(
        () => tableState.value.sort,
        s => {
            list.sort.value = sortFromState(s, columns, defaultSort);
        },
        { deep: true },
    );
    watch(
        () => tableState.value.pageSize,
        size => {
            list.pageSize.value = size;
        },
    );

    function captureView(): TableViewState {
        return {
            filters: { view: '', ...list.filters.value },
            sort: { ...list.sort.value },
            columnOrder: [...tableState.value.columnOrder],
            hiddenColumns: [...tableState.value.hiddenColumns],
        };
    }
    function applyView(state: TableViewState): void {
        const sort = sortToState(state.sort as unknown as RegisterSort, columns);
        tableState.value.sort = sort;
        list.sort.value = sortFromState(sort, columns, defaultSort);
        list.filters.value = { ...BLANK_REGISTER_FILTERS, ...state.filters };
    }

    return { tableState, update, captureView, applyView };
}
