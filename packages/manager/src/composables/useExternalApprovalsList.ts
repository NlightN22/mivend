import { onMounted, ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { buildExternalColumns } from '../components/approvals/externalApprovalsColumns';
import {
    BLANK_EXTERNAL_FILTERS,
    EXTERNAL_SORT_FIELDS,
    EXTERNAL_VIEWS,
    externalConditionsFromUrl,
    externalConditionsToUrl,
    fetchExternalApprovals,
    toExternalFilter,
    type ExternalApprovalItem,
    type ExternalApprovalsFilters,
} from '../api/externalApprovalList';
import { useUrlSyncedState } from './useUrlSyncedState';

export interface ExternalSort {
    field: string;
    dir: 'ASC' | 'DESC';
}

const URL_DEFAULTS = {
    search: '',
    view: 'all',
    filters: '',
    sortField: 'createdAt',
    sortDir: 'DESC',
    pageSize: '10',
};

export interface ExternalApprovalsListState {
    items: Ref<ExternalApprovalItem[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    filters: Ref<ExternalApprovalsFilters>;
    sort: Ref<ExternalSort>;
    page: Ref<number>;
    pageSize: Ref<number>;
    viewCounts: Ref<Record<string, number> | null>;
    reload: () => void;
}

// Filters, sort, page and page size live in the URL next to the `tab` key, so the list is a shareable link.
export function useExternalApprovalsList(): ExternalApprovalsListState {
    const filterColumns = toFilterColumns(buildExternalColumns());
    const { fromQuery, toQuery } = useUrlSyncedState(URL_DEFAULTS, 'ext');
    const url = { ...URL_DEFAULTS };
    const page = ref(1);
    fromQuery(url, page);

    const filters = shallowRef<ExternalApprovalsFilters>({
        search: url.search,
        view: EXTERNAL_VIEWS.some(v => v.key === url.view) ? url.view : 'all',
        conditions: externalConditionsFromUrl(url.filters, filterColumns),
    });
    const sort = ref<ExternalSort>({
        field: EXTERNAL_SORT_FIELDS.includes(url.sortField) ? url.sortField : 'createdAt',
        dir: url.sortDir === 'ASC' ? 'ASC' : 'DESC',
    });
    const pageSize = ref(Number(url.pageSize) > 0 ? Number(url.pageSize) : 10);
    const items = ref<ExternalApprovalItem[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);
    const viewCounts = ref<Record<string, number> | null>(null);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchExternalApprovals({
                    filter: toExternalFilter(filters.value, filterColumns),
                    sort: { [sort.value.field]: sort.value.dir },
                    take: pageSize.value,
                    skip: (page.value - 1) * pageSize.value,
                });
            } catch (e) {
                console.warn('[external approvals] could not load the list:', e);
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
        const base = { ...filters.value, view: 'all' };
        try {
            const counts = await Promise.all(
                EXTERNAL_VIEWS.map(v =>
                    fetchExternalApprovals({
                        take: 0,
                        filter: toExternalFilter({ ...base, view: v.key }, filterColumns),
                    }),
                ),
            );
            viewCounts.value = Object.fromEntries(
                EXTERNAL_VIEWS.map((v, i) => [v.key, counts[i].totalItems]),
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
                filters: externalConditionsToUrl(filters.value.conditions),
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

export { BLANK_EXTERNAL_FILTERS };
