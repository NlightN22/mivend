import { onMounted, ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { buildTerritoryColumns } from '../components/territories/territoriesColumns';
import {
    TERRITORY_SORT_FIELDS,
    TERRITORY_VIEWS,
    fetchTerritories,
    territoryConditionsFromUrl,
    territoryConditionsToUrl,
    toTerritoryOptions,
    type TerritoriesFilters,
    type TerritoryListItem,
} from '../api/territoriesList';
import { useUrlSyncedState } from './useUrlSyncedState';

export interface TerritoriesSort {
    field: string;
    dir: 'ASC' | 'DESC';
}

const URL_DEFAULTS = {
    search: '',
    view: 'all',
    filters: '',
    sortField: 'name',
    sortDir: 'ASC',
    pageSize: '10',
};

export interface TerritoriesListState {
    items: Ref<TerritoryListItem[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    filters: Ref<TerritoriesFilters>;
    sort: Ref<TerritoriesSort>;
    page: Ref<number>;
    pageSize: Ref<number>;
    viewCounts: Ref<Record<string, number> | null>;
    reload: () => void;
}

// Search, chip, builder conditions, sort, page and page size live in the URL, so the list is a link.
export function useTerritoriesList(): TerritoriesListState {
    const filterColumns = toFilterColumns(buildTerritoryColumns());
    const { fromQuery, toQuery } = useUrlSyncedState(URL_DEFAULTS, 't');
    const url = { ...URL_DEFAULTS };
    const page = ref(1);
    fromQuery(url, page);

    const filters = shallowRef<TerritoriesFilters>({
        search: url.search,
        view: TERRITORY_VIEWS.some(v => v.key === url.view) ? url.view : 'all',
        conditions: territoryConditionsFromUrl(url.filters, filterColumns),
    });
    const sort = ref<TerritoriesSort>({
        field: TERRITORY_SORT_FIELDS.includes(url.sortField) ? url.sortField : 'name',
        dir: url.sortDir === 'DESC' ? 'DESC' : 'ASC',
    });
    const pageSize = ref(Number(url.pageSize) > 0 ? Number(url.pageSize) : 10);
    const items = ref<TerritoryListItem[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);
    const viewCounts = ref<Record<string, number> | null>(null);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchTerritories({
                    ...toTerritoryOptions(filters.value, filterColumns),
                    sort: { [sort.value.field]: sort.value.dir },
                    take: pageSize.value,
                    skip: (page.value - 1) * pageSize.value,
                });
            } catch (e) {
                console.warn('[territories] could not load the list:', e);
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

    // Each chip counts what clicking it would show, under the other active filters.
    async function loadCounts(): Promise<void> {
        try {
            const counts = await Promise.all(
                TERRITORY_VIEWS.map(v =>
                    fetchTerritories({
                        ...toTerritoryOptions({ ...filters.value, view: v.key }, filterColumns),
                        take: 0,
                    }),
                ),
            );
            viewCounts.value = Object.fromEntries(
                TERRITORY_VIEWS.map((v, i) => [v.key, counts[i].totalItems]),
            );
        } catch {
            viewCounts.value = null;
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
                view: filters.value.view,
                filters: territoryConditionsToUrl(filters.value.conditions),
                sortField: sort.value.field,
                sortDir: sort.value.dir,
                pageSize: String(pageSize.value),
            },
            page,
        );
    });
    watch(
        () => [filters.value.search, filters.value.conditions],
        () => void loadCounts(),
    );

    onMounted(() => {
        reload();
        void loadCounts();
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
        viewCounts,
        reload,
    };
}
