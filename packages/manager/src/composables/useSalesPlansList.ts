import { onMounted, ref, shallowRef, watch, type Ref } from 'vue';
import { useDebouncedCallback, useLatestRequest } from '@mivend/ui-kit';
import {
    fetchSalesPlansList,
    fetchSalesPlansViewCounts,
    type SalesPlansListFilters,
    type SalesPlansSort,
    type SalesPlansViewCounts,
} from '../api/salesPlansList';
import type { SalesPlanListItem } from '../api/salesPlans';
import { useUrlSearchParam } from './useUrlSearchParam';
import { useUrlSyncedState } from './useUrlSyncedState';
import {
    SALES_PLANS_URL_DEFAULTS,
    fromSalesPlansUrlState,
    toSalesPlansUrlState,
    type SalesPlansUrlState,
} from './salesPlansListUrl';

export interface SalesPlansListState {
    items: Ref<SalesPlanListItem[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => void;
    filters: Ref<SalesPlansListFilters>;
    sort: Ref<SalesPlansSort>;
    page: Ref<number>;
    pageSize: Ref<number>;
    counts: Ref<SalesPlansViewCounts | null>;
    countsLoading: Ref<boolean>;
}

// Search, chip, builder conditions, sort, page and page size live in the URL, so a filtered list is a link.
export function useSalesPlansList(): SalesPlansListState {
    const { fromQuery, toQuery } = useUrlSyncedState(SALES_PLANS_URL_DEFAULTS, '');
    const urlState: SalesPlansUrlState = { ...SALES_PLANS_URL_DEFAULTS };
    const page = ref(1);
    fromQuery(urlState, page);
    const initial = fromSalesPlansUrlState(urlState);

    const filters = shallowRef<SalesPlansListFilters>(initial.filters);
    const sort = ref<SalesPlansSort>(initial.sort);
    const pageSize = ref(initial.pageSize);
    const items = ref<SalesPlanListItem[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchSalesPlansList(
                    filters.value,
                    page.value,
                    pageSize.value,
                    sort.value,
                );
            } catch (e) {
                console.warn('[sales-plans] could not load the list:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            items.value = result?.items ?? [];
            totalItems.value = result?.totalItems ?? 0;
        },
    );
    const reload = (): void => void run();

    // Chip counts follow the search and the builder; a failure keeps the previous numbers.
    const counts = ref<SalesPlansViewCounts | null>(null);
    const { loading: countsLoading, run: runCounts } = useLatestRequest(
        () => fetchSalesPlansViewCounts(filters.value),
        result => {
            counts.value = result;
        },
    );
    const refreshCounts = (): void => {
        runCounts().catch(e => {
            console.warn('[sales-plans] could not load status counts:', e);
        });
    };
    const refreshCountsSoon = useDebouncedCallback(refreshCounts, 250);

    useUrlSearchParam(filters, '');

    watch([filters, sort, pageSize], () => {
        page.value = 1;
    });
    watch([filters, sort, pageSize, page], () => {
        reload();
        toQuery(toSalesPlansUrlState(filters.value, sort.value, pageSize.value), page);
    });
    watch(
        () => [filters.value.search, filters.value.conditions],
        () => refreshCountsSoon(),
    );

    onMounted(() => {
        reload();
        refreshCounts();
    });

    return {
        items,
        totalItems,
        loading,
        failed,
        reload,
        filters,
        sort,
        page,
        pageSize,
        counts,
        countsLoading,
    };
}
