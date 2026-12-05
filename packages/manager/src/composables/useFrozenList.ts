import { onMounted, ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import {
    conditionsFromQuery,
    conditionsToQuery,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import type { FrozenFilters, FrozenRequest } from '../api/salesPlanFrozen';
import { useUrlSyncedState } from './useUrlSyncedState';

export interface FrozenSort {
    field: string;
    dir: 'ASC' | 'DESC';
}

export interface FrozenListState<R> {
    urlPrefix: string;
    columns: AdvancedDataTableColumn[];
    defaultSort: FrozenSort;
    filters: Ref<FrozenFilters>;
    sort: Ref<FrozenSort>;
    page: Ref<number>;
    pageSize: Ref<number>;
    result: Ref<R | null>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => void;
}

interface Options<R> {
    urlPrefix: string;
    columns: AdvancedDataTableColumn[];
    // What the list reads besides its own state (the revision, the metric); a change goes back to page one.
    key: () => string;
    load: (request: FrozenRequest) => Promise<R>;
}

const URL_DEFAULTS = {
    search: '',
    filters: '',
    sortField: 'customer',
    sortDir: 'ASC',
    pageSize: '10',
};

// One server page of a frozen composition list; search, conditions, sort, page and page size live in the URL.
export function useFrozenList<R>(options: Options<R>): FrozenListState<R> {
    const filterColumns = toFilterColumns(options.columns);
    const { fromQuery, toQuery } = useUrlSyncedState(URL_DEFAULTS, options.urlPrefix);
    const url = { ...URL_DEFAULTS };
    const page = ref(1);
    fromQuery(url, page);

    const defaultSort: FrozenSort = { field: 'customer', dir: 'ASC' };
    const sortFields = options.columns.flatMap(c => (c.sortField ? [c.sortField] : []));
    const filters = shallowRef<FrozenFilters>({
        search: url.search,
        conditions: conditionsFromQuery(url.filters, filterColumns),
    });
    const sort = ref<FrozenSort>({
        field: sortFields.includes(url.sortField) ? url.sortField : defaultSort.field,
        dir: url.sortDir === 'DESC' ? 'DESC' : 'ASC',
    });
    const pageSize = ref(Number(url.pageSize) > 0 ? Number(url.pageSize) : 10);
    const result = shallowRef<R | null>(null);
    const failed = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return {
                    value: await options.load({
                        filters: filters.value,
                        columns: filterColumns,
                        sort: sort.value,
                        take: pageSize.value,
                        skip: (page.value - 1) * pageSize.value,
                    }),
                };
            } catch (e) {
                console.warn('[sales-plans] could not load the frozen composition:', e);
                return null;
            }
        },
        loaded => {
            failed.value = loaded === null;
            result.value = loaded?.value ?? null;
        },
    );
    const reload = (): void => void run();

    watch([filters, sort, pageSize, options.key], () => {
        page.value = 1;
    });
    watch([filters, sort, pageSize, page, options.key], () => {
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
    onMounted(reload);

    return {
        urlPrefix: options.urlPrefix,
        columns: options.columns,
        defaultSort,
        filters,
        sort,
        page,
        pageSize,
        result,
        loading,
        failed,
        reload,
    };
}
