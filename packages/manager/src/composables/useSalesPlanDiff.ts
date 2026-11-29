import { ref, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchSalesPlanDiff, type SalesPlanDiffRow } from '../api/salesPlans';

export interface SalesPlanDiffState {
    rows: Ref<SalesPlanDiffRow[] | null>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    open: (fromId: string, toId: string) => void;
    close: () => void;
}

export function useSalesPlanDiff(): SalesPlanDiffState {
    const rows = ref<SalesPlanDiffRow[] | null>(null);
    const failed = ref(false);
    const pair = ref<[string, string] | null>(null);
    const { loading, run } = useLatestRequest(
        async () => {
            if (!pair.value) return [];
            try {
                return await fetchSalesPlanDiff(pair.value[0], pair.value[1]);
            } catch (e) {
                console.warn('[sales-plans] could not compare the revisions:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            rows.value = result ?? [];
        },
    );
    return {
        rows,
        loading,
        failed,
        open: (fromId, toId) => {
            pair.value = [fromId, toId];
            rows.value = [];
            void run();
        },
        close: () => {
            pair.value = null;
            rows.value = null;
        },
    };
}
