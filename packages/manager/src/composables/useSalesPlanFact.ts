import { ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchSalesPlanFact, type SalesPlanFactRow } from '../api/salesPlans';

export interface SalesPlanFactState {
    rows: Ref<SalesPlanFactRow[]>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => void;
}

// The fact comes from the analytics service on every open; nothing is stored back.
export function useSalesPlanFact(versionId: () => string | null): SalesPlanFactState {
    const rows = ref<SalesPlanFactRow[]>([]);
    const failed = ref(false);
    const { loading, run } = useLatestRequest(
        async () => {
            const id = versionId();
            if (!id) return [];
            try {
                return await fetchSalesPlanFact(id);
            } catch (e) {
                console.warn('[sales-plans] could not load the fact:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            rows.value = result ?? [];
        },
    );
    const reload = (): void => void run();
    watch(versionId, reload, { immediate: true });
    return { rows, loading, failed, reload };
}
