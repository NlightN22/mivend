import { onMounted, ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import {
    conditionsFromQuery,
    conditionsToQuery,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { buildProductViolationColumns } from '../components/territories/productViolationColumns';
import {
    VIOLATION_SORT_FIELDS,
    fetchProductCoverage,
    fetchProductViolations,
    recheckProductCoverage,
    toViolationOptions,
    type ProductCoverage,
    type ProductViolation,
} from '../api/territoryProductCoverage';
import { useUrlSyncedState } from './useUrlSyncedState';

const URL_DEFAULTS = {
    filters: '',
    sortField: 'detectedAt',
    sortDir: 'DESC',
    pageSize: '10',
};

export interface TerritoryProductCoverageState {
    coverage: Ref<ProductCoverage | null>;
    coverageFailed: Ref<boolean>;
    conditions: Ref<FilterCondition[]>;
    sort: Ref<{ field: string; dir: 'ASC' | 'DESC' }>;
    page: Ref<number>;
    pageSize: Ref<number>;
    items: Ref<ProductViolation[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    rechecking: Ref<string>;
    recheckFailed: Ref<boolean>;
    reload: () => void;
    reloadCoverage: () => Promise<void>;
    recheck: (territoryId: string) => Promise<void>;
}

// Cards and the violations list are read separately from the counterparty coverage; the list state lives in the URL.
export function useTerritoryProductCoverage(): TerritoryProductCoverageState {
    const filterColumns = toFilterColumns(buildProductViolationColumns());
    const { fromQuery, toQuery } = useUrlSyncedState(URL_DEFAULTS, 'p');
    const url = { ...URL_DEFAULTS };
    const page = ref(1);
    fromQuery(url, page);

    const coverage = ref<ProductCoverage | null>(null);
    const coverageFailed = ref(false);
    const conditions = shallowRef<FilterCondition[]>(
        conditionsFromQuery(url.filters, filterColumns),
    );
    const sort = ref({
        field: VIOLATION_SORT_FIELDS.includes(url.sortField) ? url.sortField : 'detectedAt',
        dir: url.sortDir === 'ASC' ? ('ASC' as const) : ('DESC' as const),
    });
    const pageSize = ref(Number(url.pageSize) > 0 ? Number(url.pageSize) : 10);
    const items = ref<ProductViolation[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);
    const rechecking = ref('');
    const recheckFailed = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchProductViolations({
                    ...toViolationOptions(conditions.value, filterColumns),
                    sort: { [sort.value.field]: sort.value.dir },
                    take: pageSize.value,
                    skip: (page.value - 1) * pageSize.value,
                });
            } catch (e) {
                console.warn('[territories] could not load the product violations:', e);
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

    async function reloadCoverage(): Promise<void> {
        try {
            coverage.value = await fetchProductCoverage();
            coverageFailed.value = false;
        } catch (e) {
            console.warn('[territories] could not load the product coverage:', e);
            coverageFailed.value = true;
        }
    }

    async function recheck(territoryId: string): Promise<void> {
        rechecking.value = territoryId;
        recheckFailed.value = false;
        try {
            await recheckProductCoverage(territoryId);
            reload();
            await reloadCoverage();
        } catch (e) {
            console.warn('[territories] could not recheck the territory:', e);
            recheckFailed.value = true;
        } finally {
            rechecking.value = '';
        }
    }

    watch([conditions, sort, pageSize], () => {
        page.value = 1;
    });
    watch([conditions, sort, pageSize, page], () => {
        reload();
        toQuery(
            {
                filters: conditionsToQuery(conditions.value),
                sortField: sort.value.field,
                sortDir: sort.value.dir,
                pageSize: String(pageSize.value),
            },
            page,
        );
    });

    onMounted(() => {
        reload();
        void reloadCoverage();
    });

    return {
        coverage,
        coverageFailed,
        conditions,
        sort,
        page,
        pageSize,
        items,
        totalItems,
        loading,
        failed,
        rechecking,
        recheckFailed,
        reload,
        reloadCoverage,
        recheck,
    };
}
