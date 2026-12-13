import { computed, ref, shallowRef, watch, type ComputedRef, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchLifecycleStates, type PartnerLifecycleState } from '../api/partnerLifecycle';

// One batched read for the listed partners; a partner without a computed state is simply absent.
export function usePartnerLifecycleStates(partnerIds: ComputedRef<string[]> | Ref<string[]>): {
    byPartner: Ref<ReadonlyMap<string, PartnerLifecycleState>>;
    failed: Ref<boolean>;
    reload: () => void;
} {
    const byPartner = shallowRef<ReadonlyMap<string, PartnerLifecycleState>>(new Map());
    const failed = ref(false);
    const { run, cancel } = useLatestRequest(
        async (ids: string[]) => {
            try {
                return await fetchLifecycleStates(ids);
            } catch (e) {
                console.warn('[partners] could not load the lifecycle states:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            byPartner.value = result ?? new Map();
        },
    );
    const key = computed(() => partnerIds.value.join(','));
    const reload = (): void => {
        if (partnerIds.value.length === 0) {
            cancel();
            failed.value = false;
            byPartner.value = new Map();
            return;
        }
        void run(partnerIds.value);
    };
    watch(key, reload, { immediate: true });
    return { byPartner, failed, reload };
}
