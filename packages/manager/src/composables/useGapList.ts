import { onMounted, ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import {
    conditionsFromQuery,
    conditionsToQuery,
    toVendureFilter,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { useUrlSyncedState } from './useUrlSyncedState';

export interface GapSort {
    field: string;
    dir: 'ASC' | 'DESC';
}

export interface GapListState<T> {
    conditions: Ref<FilterCondition[]>;
    sort: Ref<GapSort>;
    page: Ref<number>;
    pageSize: Ref<number>;
    items: Ref<T[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => void;
}

interface Config<T> {
    prefix: string;
    columns: AdvancedDataTableColumn[];
    sortFields: string[];
    defaultSort: GapSort;
    fetch: (options: {
        filter: ReturnType<typeof toVendureFilter>;
        sort: Record<string, 'ASC' | 'DESC'>;
        take: number;
        skip: number;
    }) => Promise<{ items: T[]; totalItems: number }>;
}

// One bounded server page; builder conditions, sort, page and page size live in the URL under the prefix.
export function useGapList<T>(config: Config<T>): GapListState<T> {
    const filterColumns = toFilterColumns(config.columns);
    const defaults = {
        filters: '',
        sortField: config.defaultSort.field,
        sortDir: config.defaultSort.dir,
        pageSize: '10',
    };
    const { fromQuery, toQuery } = useUrlSyncedState(defaults, config.prefix);
    const url = { ...defaults };
    const page = ref(1);
    fromQuery(url, page);

    const conditions = shallowRef<FilterCondition[]>(
        conditionsFromQuery(url.filters, filterColumns),
    );
    const sort = ref<GapSort>({
        field: config.sortFields.includes(url.sortField) ? url.sortField : config.defaultSort.field,
        dir: url.sortDir === 'ASC' ? 'ASC' : 'DESC',
    });
    const pageSize = ref(Number(url.pageSize) > 0 ? Number(url.pageSize) : 10);
    const items = ref<T[]>([]) as Ref<T[]>;
    const totalItems = ref(0);
    const failed = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await config.fetch({
                    filter: toVendureFilter(conditions.value, filterColumns),
                    sort: { [sort.value.field]: sort.value.dir },
                    take: pageSize.value,
                    skip: (page.value - 1) * pageSize.value,
                });
            } catch (e) {
                console.warn('[territories] could not load a gap report list:', e);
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
    onMounted(reload);

    return { conditions, sort, page, pageSize, items, totalItems, loading, failed, reload };
}
