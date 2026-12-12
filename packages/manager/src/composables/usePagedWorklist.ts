import { onMounted, ref, shallowRef, watch, type Ref } from 'vue';
import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import {
    conditionsFromQuery,
    conditionsToQuery,
    toVendureFilter,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { useUrlSyncedState } from './useUrlSyncedState';

export interface PagedWorklistState<T> {
    items: Ref<T[]>;
    totalItems: Ref<number>;
    conditions: Ref<FilterCondition[]>;
    page: Ref<number>;
    pageSize: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => Promise<void>;
}

export type WorklistFetch<T> = (
    filter: Record<string, unknown>,
    take: number,
    skip: number,
) => Promise<{ items: T[]; totalItems: number }>;

// The server filter of the builder conditions on the table's filterable columns.
export function worklistFilter(
    conditions: FilterCondition[],
    columns: AdvancedDataTableColumn[],
): Record<string, unknown> {
    return toVendureFilter(conditions, toFilterColumns(columns));
}

// A fix queue: server-side paging and builder filters, the order is fixed by the server.
// The conditions and the page live in the URL under `urlPrefix`, so a filtered queue is a link.
export function usePagedWorklist<T>(
    fetchPage: WorklistFetch<T>,
    label: string,
    options: { columns: AdvancedDataTableColumn[]; urlPrefix: string },
): PagedWorklistState<T> {
    const defaults = { filters: '' };
    const { fromQuery, toQuery } = useUrlSyncedState(defaults, options.urlPrefix);
    const url = { ...defaults };
    const page = ref(1);
    fromQuery(url, page);
    const conditions = shallowRef<FilterCondition[]>(
        conditionsFromQuery(url.filters, toFilterColumns(options.columns)),
    );
    const items = ref<T[]>([]) as Ref<T[]>;
    const totalItems = ref(0);
    const pageSize = ref(20);
    const loading = ref(false);
    const failed = ref(false);
    let latest = 0;

    async function reload(): Promise<void> {
        const mine = ++latest;
        loading.value = true;
        failed.value = false;
        try {
            const result = await fetchPage(
                worklistFilter(conditions.value, options.columns),
                pageSize.value,
                (page.value - 1) * pageSize.value,
            );
            if (mine !== latest) return;
            items.value = result.items;
            totalItems.value = result.totalItems;
        } catch (e) {
            if (mine !== latest) return;
            console.warn(`[partners] could not load ${label}:`, e);
            failed.value = true;
        } finally {
            if (mine === latest) loading.value = false;
        }
    }

    watch([conditions, pageSize], () => {
        page.value = 1;
    });
    watch([conditions, pageSize, page], () => {
        void reload();
        toQuery({ filters: conditionsToQuery(conditions.value) }, page);
    });
    onMounted(reload);

    return { items, totalItems, conditions, page, pageSize, loading, failed, reload };
}
