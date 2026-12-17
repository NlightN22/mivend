import { onMounted, ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    conditionsFromQuery,
    conditionsToQuery,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { buildNotReadyColumns } from '../components/partners/notReadyColumns';
import {
    fetchNotReadyCounterparties,
    toNotReadyQuery,
    type NotReadyFilters,
    type NotReadyItem,
} from '../api/notReadyCounterparties';
import { useUrlSyncedState } from './useUrlSyncedState';

const URL_DEFAULTS = { search: '', filters: '', pageSize: '20' };

export interface NotReadyState {
    items: Ref<NotReadyItem[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    filters: Ref<NotReadyFilters>;
    page: Ref<number>;
    pageSize: Ref<number>;
    reload: () => void;
}

// Search, builder conditions, page and page size live in the URL, so the list is a link.
export function useNotReadyCounterparties(): NotReadyState {
    const filterColumns = toFilterColumns(buildNotReadyColumns());
    const { fromQuery, toQuery } = useUrlSyncedState(URL_DEFAULTS, 'nr');
    const url = { ...URL_DEFAULTS };
    const page = ref(1);
    fromQuery(url, page);

    const filters = shallowRef<NotReadyFilters>({
        search: url.search,
        conditions: conditionsFromQuery(url.filters, filterColumns),
    });
    const pageSize = ref(Number(url.pageSize) > 0 ? Number(url.pageSize) : 20);
    const items = ref<NotReadyItem[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchNotReadyCounterparties(
                    toNotReadyQuery(filters.value, filterColumns),
                    pageSize.value,
                    (page.value - 1) * pageSize.value,
                );
            } catch (e) {
                console.warn('[partners] could not load the not ready counterparties:', e);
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

    watch([filters, pageSize], () => {
        page.value = 1;
    });
    watch([filters, pageSize, page], () => {
        reload();
        toQuery(
            {
                search: filters.value.search,
                filters: conditionsToQuery(filters.value.conditions),
                pageSize: String(pageSize.value),
            },
            page,
        );
    });
    onMounted(reload);

    return { items, totalItems, loading, failed, filters, page, pageSize, reload };
}
