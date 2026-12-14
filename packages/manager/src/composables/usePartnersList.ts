import { onMounted, ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { buildPartnerColumns } from '../components/partners/partnersColumns';
import {
    PARTNER_SORT_FIELDS,
    fetchPartners,
    partnerConditionsFromUrl,
    partnerConditionsToUrl,
    toPartnerOptions,
    type PartnerListItem,
    type PartnersFilters,
} from '../api/partnersList';
import { useUrlSyncedState } from './useUrlSyncedState';

export interface PartnersSort {
    field: string;
    dir: 'ASC' | 'DESC';
}

export interface PartnersListScope {
    // Narrows the list to one responsible manager; never in the URL.
    responsibleId?: string;
    urlPrefix?: string;
}

const URL_DEFAULTS = { search: '', filters: '', sortField: 'name', sortDir: 'ASC', pageSize: '10' };

export interface PartnersListState {
    items: Ref<PartnerListItem[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    filters: Ref<PartnersFilters>;
    sort: Ref<PartnersSort>;
    page: Ref<number>;
    pageSize: Ref<number>;
    reload: () => void;
}

// Search, builder conditions, sort, page and page size live in the URL, so the list is a link.
export function usePartnersList(scope: PartnersListScope = {}): PartnersListState {
    const filterColumns = toFilterColumns(buildPartnerColumns());
    const { fromQuery, toQuery } = useUrlSyncedState(URL_DEFAULTS, scope.urlPrefix ?? 'p');
    const url = { ...URL_DEFAULTS };
    const page = ref(1);
    fromQuery(url, page);

    const filters = shallowRef<PartnersFilters>({
        search: url.search,
        conditions: partnerConditionsFromUrl(url.filters, filterColumns),
    });
    const sort = ref<PartnersSort>({
        field: PARTNER_SORT_FIELDS.includes(url.sortField) ? url.sortField : 'name',
        dir: url.sortDir === 'DESC' ? 'DESC' : 'ASC',
    });
    const pageSize = ref(Number(url.pageSize) > 0 ? Number(url.pageSize) : 10);
    const items = ref<PartnerListItem[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchPartners({
                    ...toPartnerOptions(filters.value, filterColumns, scope.responsibleId),
                    sort: { [sort.value.field]: sort.value.dir },
                    take: pageSize.value,
                    skip: (page.value - 1) * pageSize.value,
                });
            } catch (e) {
                console.warn('[partners] could not load the list:', e);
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
                filters: partnerConditionsToUrl(filters.value.conditions),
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
