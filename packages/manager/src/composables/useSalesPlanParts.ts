import { computed, ref, watch, type ComputedRef, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchSalesPlanParts, type SalesPlanPart } from '../api/salesPlans';
import { planSubmission } from '../utils/salesPlanSubmission';

export interface SalesPlanPartsState {
    shown: ComputedRef<SalesPlanPart[]>;
    pending: ComputedRef<boolean>;
    nothingToSubmit: ComputedRef<boolean>;
    failed: Ref<boolean>;
}

// Read again with every new card object, so an action shows its result.
export function useSalesPlanParts(
    versionId: () => string | null,
    card: () => unknown,
): SalesPlanPartsState {
    const parts = ref<SalesPlanPart[]>([]);
    const failed = ref(false);
    const { run } = useLatestRequest(
        async () => {
            const id = versionId();
            if (!id) return [];
            try {
                return await fetchSalesPlanParts(id);
            } catch (e) {
                console.warn('[sales-plans] could not load the parts:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            parts.value = result ?? [];
        },
    );
    watch(versionId, () => (parts.value = []));
    watch([versionId, card], () => void run(), { immediate: true });
    const state = computed(() => planSubmission(parts.value));
    return {
        shown: computed(() => state.value.shown),
        pending: computed(() => state.value.pending),
        nothingToSubmit: computed(() => state.value.nothingToSubmit),
        failed,
    };
}
