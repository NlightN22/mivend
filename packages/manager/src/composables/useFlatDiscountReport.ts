import { onMounted, ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    BLANK_FLAT_DISCOUNT_FILTERS,
    fetchFlatDiscountReport,
    flatConditionsFromQuery,
    flatConditionsToQuery,
    type FlatDiscountFilters,
    type FlatDiscountPartner,
} from '../api/flatDiscountReport';
import { useUrlSearchParam } from './useUrlSearchParam';
import { useUrlSyncedState } from './useUrlSyncedState';

export const FLAT_URL_PREFIX = 'flat.';
const URL_DEFAULTS = { search: '', filters: '', pageSize: '10' };

export interface FlatDiscountReportState {
    items: Ref<FlatDiscountPartner[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => void;
    filters: Ref<FlatDiscountFilters>;
    page: Ref<number>;
    pageSize: Ref<number>;
}

// Search, filters, page and page size live in the URL under their own prefix, apart from the other discount lists.
export function useFlatDiscountReport(urlPrefix = FLAT_URL_PREFIX): FlatDiscountReportState {
    const { fromQuery, toQuery } = useUrlSyncedState(URL_DEFAULTS, urlPrefix);
    const url = { ...URL_DEFAULTS };
    const page = ref(1);
    fromQuery(url, page);
    const filters = shallowRef<FlatDiscountFilters>({
        ...BLANK_FLAT_DISCOUNT_FILTERS,
        search: url.search,
        conditions: flatConditionsFromQuery(url.filters),
    });
    const pageSize = ref(Number(url.pageSize) > 0 ? Number(url.pageSize) : 10);
    const items = ref<FlatDiscountPartner[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchFlatDiscountReport(filters.value, page.value, pageSize.value);
            } catch (e) {
                console.warn('[flat-discounts] could not load the report:', e);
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

    useUrlSearchParam(filters, urlPrefix);
    watch([filters, pageSize], () => {
        page.value = 1;
    });
    watch([filters, pageSize, page], () => {
        reload();
        toQuery(
            {
                search: filters.value.search,
                filters: flatConditionsToQuery(filters.value.conditions),
                pageSize: String(pageSize.value),
            },
            page,
        );
    });
    onMounted(reload);

    return { items, totalItems, loading, failed, reload, filters, page, pageSize };
}
