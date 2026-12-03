import { onMounted, ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import {
    conditionsFromQuery,
    conditionsToQuery,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { buildProductUncoveredColumns } from '../components/territories/productUncoveredColumns';
import {
    UNCOVERED_SORT_FIELDS,
    toUncoveredOptions,
    type UncoveredFilters,
} from '../api/productUncoveredList';
import {
    fetchControlSummary,
    fetchUncoveredCustomers,
    type ProductControlSummary,
    type UncoveredCustomer,
} from '../api/territoryProductControl';
import { useUrlSyncedState } from './useUrlSyncedState';

const URL_DEFAULTS = {
    search: '',
    filters: '',
    sortField: 'uncovered',
    sortDir: 'DESC',
    pageSize: '10',
};

export interface UncoveredSort {
    field: string;
    dir: 'ASC' | 'DESC';
}

export interface ProductUncoveredState {
    summary: Ref<ProductControlSummary | null>;
    summaryFailed: Ref<boolean>;
    filters: Ref<UncoveredFilters>;
    sort: Ref<UncoveredSort>;
    page: Ref<number>;
    pageSize: Ref<number>;
    items: Ref<UncoveredCustomer[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => void;
    reloadSummary: () => Promise<void>;
}

// Cards and one bounded server page; search, builder conditions, sort, page and page size live in the URL.
export function useProductUncovered(): ProductUncoveredState {
    const filterColumns = toFilterColumns(buildProductUncoveredColumns());
    const { fromQuery, toQuery } = useUrlSyncedState(URL_DEFAULTS, 'u');
    const url = { ...URL_DEFAULTS };
    const page = ref(1);
    fromQuery(url, page);

    const summary = ref<ProductControlSummary | null>(null);
    const summaryFailed = ref(false);
    const filters = shallowRef<UncoveredFilters>({
        search: url.search,
        conditions: conditionsFromQuery(url.filters, filterColumns),
    });
    const sort = ref<UncoveredSort>({
        field: UNCOVERED_SORT_FIELDS.includes(url.sortField) ? url.sortField : 'uncovered',
        dir: url.sortDir === 'ASC' ? 'ASC' : 'DESC',
    });
    const pageSize = ref(Number(url.pageSize) > 0 ? Number(url.pageSize) : 10);
    const items = ref<UncoveredCustomer[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchUncoveredCustomers({
                    ...toUncoveredOptions(filters.value, filterColumns),
                    sort: { [sort.value.field]: sort.value.dir },
                    take: pageSize.value,
                    skip: (page.value - 1) * pageSize.value,
                });
            } catch (e) {
                console.warn('[territories] could not load the uncovered customers:', e);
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

    async function reloadSummary(): Promise<void> {
        try {
            summary.value = await fetchControlSummary();
            summaryFailed.value = false;
        } catch (e) {
            console.warn('[territories] could not load the control summary:', e);
            summaryFailed.value = true;
        }
    }

    watch([filters, sort, pageSize], () => {
        page.value = 1;
    });
    watch([filters, sort, pageSize, page], () => {
        reload();
        toQuery(
            {
                search: filters.value.search,
                filters: conditionsToQuery(filters.value.conditions),
                sortField: sort.value.field,
                sortDir: sort.value.dir,
                pageSize: String(pageSize.value),
            },
            page,
        );
    });
    onMounted(() => {
        reload();
        void reloadSummary();
    });

    return {
        summary,
        summaryFailed,
        filters,
        sort,
        page,
        pageSize,
        items,
        totalItems,
        loading,
        failed,
        reload,
        reloadSummary,
    };
}
