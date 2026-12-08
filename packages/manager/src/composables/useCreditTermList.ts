import { onMounted, ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchCreditTermRequests,
    fetchCreditTermViewCounts,
    type CreditTermListFilters,
    type CreditTermRow,
    type CreditTermSort,
} from '../api/creditTermList';
import { useUrlSearchParam } from './useUrlSearchParam';
import { useUrlSyncedState } from './useUrlSyncedState';
import {
    CREDIT_TERM_URL_DEFAULTS,
    fromCreditTermUrlState,
    toCreditTermUrlState,
    type CreditTermUrlState,
} from './creditTermListUrl';

export interface CreditTermListState {
    items: Ref<CreditTermRow[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => void;
    filters: Ref<CreditTermListFilters>;
    sort: Ref<CreditTermSort>;
    page: Ref<number>;
    pageSize: Ref<number>;
    viewCounts: Ref<Record<string, number> | null>;
}

// Search, chip, filters, sort, page and page size live in the URL: a filtered list is a link.
export function useCreditTermList(): CreditTermListState {
    const { fromQuery, toQuery } = useUrlSyncedState(CREDIT_TERM_URL_DEFAULTS, '');
    const urlState: CreditTermUrlState = { ...CREDIT_TERM_URL_DEFAULTS };
    const page = ref(1);
    fromQuery(urlState, page);
    const initial = fromCreditTermUrlState(urlState);

    const filters = shallowRef<CreditTermListFilters>(initial.filters);
    const sort = ref<CreditTermSort>(initial.sort);
    const pageSize = ref(initial.pageSize);
    const items = ref<CreditTermRow[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);
    const viewCounts = ref<Record<string, number> | null>(null);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchCreditTermRequests(
                    filters.value,
                    page.value,
                    pageSize.value,
                    sort.value,
                );
            } catch (e) {
                console.warn('[credit-term] could not load the list:', e);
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

    async function loadCounts(): Promise<void> {
        try {
            viewCounts.value = await fetchCreditTermViewCounts(filters.value);
        } catch {
            viewCounts.value = null;
        }
    }

    useUrlSearchParam(filters, '');

    watch([filters, sort, pageSize], () => {
        page.value = 1;
    });
    watch([filters, sort, pageSize, page], () => {
        reload();
        toQuery(toCreditTermUrlState(filters.value, sort.value, pageSize.value), page);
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
        reload,
        filters,
        sort,
        page,
        pageSize,
        viewCounts,
    };
}
