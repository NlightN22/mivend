import { onMounted, ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchControlSummary,
    fetchUncoveredCustomers,
    type ProductControlSummary,
    type UncoveredCustomer,
} from '../api/territoryProductControl';
import { MIN_NAME_PART } from '../api/territoryProductRules';

const SEARCH_DELAY_MS = 350;

export interface ProductUncoveredState {
    summary: Ref<ProductControlSummary | null>;
    summaryFailed: Ref<boolean>;
    search: Ref<string>;
    page: Ref<number>;
    pageSize: Ref<number>;
    items: Ref<UncoveredCustomer[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => void;
    reloadSummary: () => Promise<void>;
}

// Cards and one bounded page of customers with uncovered products; a stale page never replaces a newer one.
export function useProductUncovered(): ProductUncoveredState {
    const summary = ref<ProductControlSummary | null>(null);
    const summaryFailed = ref(false);
    const search = ref('');
    const page = ref(1);
    const pageSize = ref(10);
    const items = ref<UncoveredCustomer[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);
    let timer: ReturnType<typeof setTimeout> | undefined;

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchUncoveredCustomers({
                    search: search.value.trim(),
                    skip: (page.value - 1) * pageSize.value,
                    take: pageSize.value,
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

    watch(search, () => {
        clearTimeout(timer);
        const term = search.value.trim();
        if (term.length > 0 && term.length < MIN_NAME_PART) return;
        timer = setTimeout(() => {
            page.value = 1;
            reload();
        }, SEARCH_DELAY_MS);
    });
    watch(pageSize, () => {
        page.value = 1;
        reload();
    });
    watch(page, reload);
    onMounted(() => {
        reload();
        void reloadSummary();
    });

    return {
        summary,
        summaryFailed,
        search,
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
