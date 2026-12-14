import { onMounted, ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import {
    registerConditionsFromUrl,
    registerConditionsToUrl,
    toRegisterFilter,
    type RegisterFilters,
    type RegisterPage,
} from '../api/rebateRegister';
import { useUrlSyncedState } from './useUrlSyncedState';
import { ownershipArg, toOwnership, type Ownership } from '../api/ownership';

export interface RegisterSort {
    field: string;
    dir: 'ASC' | 'DESC';
}

export interface RegisterQuery {
    filter: Record<string, unknown>;
    sort: Record<string, 'ASC' | 'DESC'>;
    take: number;
    skip: number;
    ownership?: string;
}

export interface RegisterListSource<T> {
    urlPrefix: string;
    columns: AdvancedDataTableColumn[];
    sortFields: string[];
    defaultSort: RegisterSort;
    fetch: (query: RegisterQuery) => Promise<RegisterPage<T>>;
}

export interface RegisterListState<T> {
    items: Ref<T[]>;
    totalItems: Ref<number>;
    capped: Ref<boolean>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    filters: Ref<RegisterFilters>;
    sort: Ref<RegisterSort>;
    page: Ref<number>;
    pageSize: Ref<number>;
    ownership: Ref<Ownership>;
    reload: () => void;
}

// Search, builder conditions, sort, page and page size live in the URL, so the list is a link.
export function useRebateRegisterList<T>(source: RegisterListSource<T>): RegisterListState<T> {
    const defaults = {
        search: '',
        filters: '',
        sortField: '',
        sortDir: '',
        pageSize: '10',
        own: 'all',
    };
    const filterColumns = toFilterColumns(source.columns);
    const { fromQuery, toQuery } = useUrlSyncedState(defaults, source.urlPrefix);
    const url = { ...defaults };
    const page = ref(1);
    fromQuery(url, page);

    const filters = shallowRef<RegisterFilters>({
        search: url.search,
        conditions: registerConditionsFromUrl(url.filters, filterColumns),
    });
    const sort = ref<RegisterSort>(
        source.sortFields.includes(url.sortField)
            ? { field: url.sortField, dir: url.sortDir === 'ASC' ? 'ASC' : 'DESC' }
            : { ...source.defaultSort },
    );
    const pageSize = ref(Number(url.pageSize) > 0 ? Number(url.pageSize) : 10);
    const ownership = ref<Ownership>(toOwnership(url.own));
    const items = ref<T[]>([]) as Ref<T[]>;
    const totalItems = ref(0);
    const capped = ref(false);
    const failed = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await source.fetch({
                    filter: toRegisterFilter(filters.value, filterColumns),
                    sort: { [sort.value.field]: sort.value.dir },
                    take: pageSize.value,
                    skip: (page.value - 1) * pageSize.value,
                    ownership: ownershipArg(ownership.value),
                });
            } catch (e) {
                console.warn('[commercial-terms] could not load the register:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            items.value = result?.items ?? [];
            totalItems.value = result?.totalItems ?? 0;
            capped.value = result?.totalItemsCapped ?? false;
        },
    );
    const reload = (): void => void run();
    const isDefaultSort = (): boolean =>
        sort.value.field === source.defaultSort.field && sort.value.dir === source.defaultSort.dir;

    watch([filters, sort, pageSize, ownership], () => {
        page.value = 1;
    });
    watch([filters, sort, pageSize, ownership, page], () => {
        reload();
        toQuery(
            {
                search: filters.value.search,
                filters: registerConditionsToUrl(filters.value.conditions),
                sortField: isDefaultSort() ? '' : sort.value.field,
                sortDir: isDefaultSort() ? '' : sort.value.dir,
                pageSize: String(pageSize.value),
                own: ownership.value,
            },
            page,
        );
    });
    onMounted(reload);

    return {
        items,
        totalItems,
        capped,
        loading,
        failed,
        filters,
        sort,
        page,
        pageSize,
        ownership,
        reload,
    };
}
