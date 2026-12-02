import { onBeforeUnmount, ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import type { DraftProductPage } from '../api/territoryProduct';
import { MIN_NAME_PART, serverMessage } from '../api/territoryProductRules';

export const DRAFT_LIST_PAGE_SIZE = 20;
const SEARCH_DELAY_MS = 350;

export interface DraftProductList {
    search: Ref<string>;
    page: Ref<number>;
    items: Ref<DraftProductPage['items']>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    error: Ref<string>;
    searchTooShort: Ref<boolean>;
}

// Reads one bounded page of the products the draft rules give; a stale page never replaces a newer one.
export function useDraftProductList(
    load: (page: { search: string; skip: number; take: number }) => Promise<DraftProductPage>,
): DraftProductList {
    const search = ref('');
    const page = ref(1);
    const items = ref<DraftProductPage['items']>([]);
    const totalItems = ref(0);
    const error = ref('');
    const searchTooShort = ref(false);
    let timer: ReturnType<typeof setTimeout> | undefined;

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return {
                    ok: true as const,
                    value: await load({
                        search: search.value.trim(),
                        skip: (page.value - 1) * DRAFT_LIST_PAGE_SIZE,
                        take: DRAFT_LIST_PAGE_SIZE,
                    }),
                };
            } catch (e) {
                return { ok: false as const, message: serverMessage(e) || 'error' };
            }
        },
        result => {
            error.value = result.ok ? '' : result.message;
            items.value = result.ok ? result.value.items : [];
            totalItems.value = result.ok ? result.value.totalItems : 0;
        },
    );

    watch(search, () => {
        clearTimeout(timer);
        const term = search.value.trim();
        searchTooShort.value = term.length > 0 && term.length < MIN_NAME_PART;
        if (searchTooShort.value) return;
        timer = setTimeout(() => {
            page.value = 1;
            void run();
        }, SEARCH_DELAY_MS);
    });
    watch(page, () => void run());
    onBeforeUnmount(() => clearTimeout(timer));
    void run();

    return { search, page, items, totalItems, loading, error, searchTooShort };
}
