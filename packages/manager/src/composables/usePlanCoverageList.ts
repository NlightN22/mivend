import { onMounted, ref, shallowRef, type Ref, type ShallowRef } from 'vue';
import { useLatestRequest, type AdvancedDataTableColumn } from '@mivend/ui-kit';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import type { CoverageListQuery } from '../api/planCoverage';
import { useCardTabList, type CardTabListState, type CardTabSort } from './useCardTabList';

export interface PlanCoverageListState<T> extends CardTabListState {
    items: ShallowRef<T[]>;
    totalItems: Ref<number>;
    // Rows of the list the caller may not read by name (partner scope); counted, never dropped.
    hidden: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => void;
}

// One bounded server page of a coverage list; its search, filters, sort and page live in the URL.
export function usePlanCoverageList<T>(options: {
    urlPrefix: string;
    columns: AdvancedDataTableColumn[];
    defaultSort: CardTabSort;
    views?: readonly string[];
    fetch: (
        query: CoverageListQuery,
        view: string,
    ) => Promise<{ items: T[]; totalItems: number; hiddenPartners?: number }>;
}): PlanCoverageListState<T> {
    const filterColumns = toFilterColumns(options.columns);
    const items = shallowRef<T[]>([]);
    const totalItems = ref(0);
    const hidden = ref(0);
    const failed = ref(false);
    let reload = (): void => undefined;
    const list = useCardTabList({
        urlPrefix: options.urlPrefix,
        filterColumns,
        sortFields: options.columns.flatMap(c => (c.sortField ? [c.sortField] : [])),
        defaultSort: options.defaultSort,
        onChange: () => reload(),
        views: options.views,
    });
    const { loading, run } = useLatestRequest(
        async () => {
            try {
                const query: CoverageListQuery = {
                    search: list.search.value,
                    conditions: list.conditions.value,
                    columns: filterColumns,
                    sort: list.sort.value,
                    take: list.pageSize.value,
                    skip: (list.page.value - 1) * list.pageSize.value,
                };
                return await options.fetch(query, list.view.value);
            } catch (e) {
                console.warn('[plan coverage] could not load the list:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            items.value = result?.items ?? [];
            totalItems.value = result?.totalItems ?? 0;
            hidden.value = result?.hiddenPartners ?? 0;
        },
    );
    reload = (): void => void run();
    onMounted(reload);

    return { ...list, items, totalItems, hidden, loading, failed, reload };
}
