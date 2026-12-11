import { onMounted, ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { buildSiteColumns } from '../components/sites/sitesColumns';
import {
    SITE_SORT_FIELDS,
    fetchSites,
    siteConditionsFromUrl,
    siteConditionsToUrl,
    toSiteOptions,
    type SiteRegistryItem,
    type SitesFilters,
} from '../api/siteRegistry';
import { useUrlSyncedState } from './useUrlSyncedState';

export interface SitesSort {
    field: string;
    dir: 'ASC' | 'DESC';
}

const URL_DEFAULTS = { search: '', filters: '', sortField: 'name', sortDir: 'ASC', pageSize: '10' };

export interface SitesListState {
    items: Ref<SiteRegistryItem[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    filters: Ref<SitesFilters>;
    sort: Ref<SitesSort>;
    page: Ref<number>;
    pageSize: Ref<number>;
    reload: () => void;
}

// Search, builder conditions, sort, page and page size live in the URL, so the list is a link.
export function useSitesList(): SitesListState {
    const filterColumns = toFilterColumns(buildSiteColumns());
    const { fromQuery, toQuery } = useUrlSyncedState(URL_DEFAULTS, 's');
    const url = { ...URL_DEFAULTS };
    const page = ref(1);
    fromQuery(url, page);

    const filters = shallowRef<SitesFilters>({
        search: url.search,
        conditions: siteConditionsFromUrl(url.filters, filterColumns),
    });
    const sort = ref<SitesSort>({
        field: SITE_SORT_FIELDS.includes(url.sortField) ? url.sortField : 'name',
        dir: url.sortDir === 'DESC' ? 'DESC' : 'ASC',
    });
    const pageSize = ref(Number(url.pageSize) > 0 ? Number(url.pageSize) : 10);
    const items = ref<SiteRegistryItem[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchSites({
                    ...toSiteOptions(filters.value, filterColumns),
                    sort: { [sort.value.field]: sort.value.dir },
                    take: pageSize.value,
                    skip: (page.value - 1) * pageSize.value,
                });
            } catch (e) {
                console.warn('[sites] could not load the list:', e);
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

    watch([filters, sort, pageSize], () => {
        page.value = 1;
    });
    watch([filters, sort, pageSize, page], () => {
        reload();
        toQuery(
            {
                search: filters.value.search,
                filters: siteConditionsToUrl(filters.value.conditions),
                sortField: sort.value.field,
                sortDir: sort.value.dir,
                pageSize: String(pageSize.value),
            },
            page,
        );
    });
    onMounted(reload);

    return { items, totalItems, loading, failed, filters, sort, page, pageSize, reload };
}
