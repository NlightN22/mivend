import { ref, watch, type Ref } from 'vue';
import type { FilterCondition } from '../MvFilterBuilder/filterBuilderTypes';
import type { DataTableState } from '../../composables/useDataTableState';

// `first` is bound to PrimeVue's paginator, follows the `page` prop and is reset with `reset-page`,
// otherwise the highlighted page and the fetched page drift apart.
export interface UseTablePaging {
    first: Ref<number>;
    onPage: (event: { page: number; rows: number }) => void;
}

export function useTablePaging(opts: {
    tableState: Ref<DataTableState>;
    page: () => number;
    totalItems: () => number;
    conditions: Ref<FilterCondition[]>;
    onResetPage: () => void;
    onPageChange: (page: number) => void;
}): UseTablePaging {
    const { tableState } = opts;
    const first = ref(0);

    // The page comes from the parent (a link, a back navigation), so the paginator follows it. The total
    // is watched too: PrimeVue clamps `first` to 0 while the total is still 0 on mount.
    watch(
        [opts.page, () => tableState.value.pageSize, opts.totalItems],
        ([page, size]) => {
            first.value = Math.max(0, (page - 1) * size);
        },
        { immediate: true },
    );

    // No "skip the first call" guard: it swallowed the first real filter change.
    watch(
        [() => tableState.value.filters, opts.conditions],
        () => {
            first.value = 0;
            opts.onResetPage();
        },
        { deep: true },
    );

    // PrimeVue keeps an equivalent page on a page-size change; the project convention is page 1.
    function onPage(event: { page: number; rows: number }): void {
        const pageSizeChanged = event.rows !== tableState.value.pageSize;
        tableState.value.pageSize = event.rows;
        if (pageSizeChanged) {
            first.value = 0;
            opts.onResetPage();
        } else {
            opts.onPageChange(event.page + 1);
        }
    }

    return { first, onPage };
}
