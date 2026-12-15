import { computed, ComputedRef, Ref, ref, watch } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchOrderReadiness, type ReadinessItem } from '../api/actingSession';

export interface UseOrderReadiness {
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    checked: Ref<boolean>;
    errors: ComputedRef<ReadinessItem[]>;
    warnings: ComputedRef<ReadinessItem[]>;
    blocked: ComputedRef<boolean>;
}

export function useOrderReadiness(
    counterpartyId: () => string | null,
    tradingPointId: () => string | null = () => null,
): UseOrderReadiness {
    const items = ref<ReadinessItem[]>([]);
    const failed = ref(false);
    const checked = ref(false);
    const { loading, run, cancel } = useLatestRequest(
        async (id: string, pointId: string | null) => {
            try {
                return await fetchOrderReadiness(id, pointId);
            } catch (e) {
                console.warn('[order-readiness] could not check:', e);
                return null;
            }
        },
        result => {
            failed.value = !result;
            items.value = result?.items ?? [];
            checked.value = true;
        },
    );

    watch(
        [counterpartyId, tradingPointId],
        ([id, pointId]) => {
            items.value = [];
            failed.value = false;
            checked.value = false;
            if (!id) {
                cancel();
                return;
            }
            void run(id, pointId || null);
        },
        { immediate: true },
    );

    const errors = computed(() => items.value.filter(i => i.severity === 'error'));
    const warnings = computed(() => items.value.filter(i => i.severity === 'warning'));
    return {
        loading,
        failed,
        checked,
        errors,
        warnings,
        blocked: computed(() => errors.value.length > 0),
    };
}
