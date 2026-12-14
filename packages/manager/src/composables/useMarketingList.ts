import { onMounted, ref, shallowRef, watch, type Ref } from 'vue';
import { useDebouncedCallback, useLatestRequest } from '@mivend/ui-kit';
import {
    DEFAULT_MARKETING_SORT,
    MARKETING_SORT_FIELDS,
    fetchMarketingCounts,
    fetchMarketingList,
    isMarketingView,
    marketingConditionsFromUrl,
    marketingConditionsToUrl,
    type MarketingActivityItem,
    type MarketingFilters,
    type MarketingSort,
    type MarketingViewCounts,
} from '../api/marketingList';
import { ownershipArg, toOwnership, type Ownership } from '../api/ownership';
import { useUrlSearchParam } from './useUrlSearchParam';
import { useUrlSyncedState } from './useUrlSyncedState';

const URL_DEFAULTS = {
    search: '',
    view: 'all',
    filters: '',
    sortField: DEFAULT_MARKETING_SORT.field as string,
    sortDir: DEFAULT_MARKETING_SORT.dir as string,
    pageSize: '10',
    own: 'all',
};

export interface MarketingListState {
    items: Ref<MarketingActivityItem[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    filters: Ref<MarketingFilters>;
    sort: Ref<MarketingSort>;
    page: Ref<number>;
    pageSize: Ref<number>;
    ownership: Ref<Ownership>;
    counts: Ref<MarketingViewCounts | null>;
    countsLoading: Ref<boolean>;
    reload: () => void;
}

// Search, view, builder conditions, sort, page and page size live in the URL, so the list is a link.
export function useMarketingList(): MarketingListState {
    const { fromQuery, toQuery } = useUrlSyncedState(URL_DEFAULTS, 'm');
    const url = { ...URL_DEFAULTS };
    const page = ref(1);
    fromQuery(url, page);

    const filters = shallowRef<MarketingFilters>({
        search: url.search,
        view: isMarketingView(url.view) ? url.view : 'all',
        conditions: marketingConditionsFromUrl(url.filters),
    });
    const sort = ref<MarketingSort>({
        field: MARKETING_SORT_FIELDS.find(f => f === url.sortField) ?? DEFAULT_MARKETING_SORT.field,
        dir: url.sortDir === 'ASC' ? 'ASC' : 'DESC',
    });
    const pageSize = ref(Number(url.pageSize) > 0 ? Number(url.pageSize) : 10);
    const ownership = ref<Ownership>(toOwnership(url.own));
    const items = ref<MarketingActivityItem[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchMarketingList(
                    filters.value,
                    page.value,
                    pageSize.value,
                    sort.value,
                    ownershipArg(ownership.value),
                );
            } catch (e) {
                console.warn('[marketing] could not load the list:', e);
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

    const counts = ref<MarketingViewCounts | null>(null);
    const { loading: countsLoading, run: runCounts } = useLatestRequest(
        () => fetchMarketingCounts(filters.value, ownershipArg(ownership.value)),
        result => {
            counts.value = result;
        },
    );
    const refreshCounts = (): void => {
        runCounts().catch(e => {
            console.warn('[marketing] could not load view counts:', e);
        });
    };
    const refreshCountsSoon = useDebouncedCallback(refreshCounts, 250);

    useUrlSearchParam(filters, 'm');

    watch([filters, sort, pageSize, ownership], () => {
        page.value = 1;
    });
    watch([filters, sort, pageSize, ownership, page], () => {
        reload();
        toQuery(
            {
                search: filters.value.search,
                view: filters.value.view,
                filters: marketingConditionsToUrl(filters.value.conditions),
                sortField: sort.value.field,
                sortDir: sort.value.dir,
                pageSize: String(pageSize.value),
                own: ownership.value,
            },
            page,
        );
    });
    watch(
        () => [filters.value.search, filters.value.conditions, ownership.value],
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
        filters,
        sort,
        page,
        pageSize,
        ownership,
        counts,
        countsLoading,
        reload,
    };
}
