import { computed, ref, shallowRef, watch, type ComputedRef, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchPartnerCommitments, type PartnerCommitmentSummary } from '../api/partnerCommitments';

export interface PartnerCommitmentsState {
    byPartner: Ref<ReadonlyMap<string, PartnerCommitmentSummary>>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => void;
}

// One batched read for the given partners; a partner without a live commitment is simply absent.
export function usePartnerCommitments(
    partnerIds: ComputedRef<string[]> | Ref<string[]>,
    enabled: () => boolean,
): PartnerCommitmentsState {
    const byPartner = shallowRef<ReadonlyMap<string, PartnerCommitmentSummary>>(new Map());
    const failed = ref(false);
    const { loading, run, cancel } = useLatestRequest(
        async (ids: string[]) => {
            try {
                return await fetchPartnerCommitments(ids);
            } catch (e) {
                console.warn('[partners] could not load the commitment summaries:', e);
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
        if (!enabled() || partnerIds.value.length === 0) {
            cancel();
            failed.value = false;
            byPartner.value = new Map();
            return;
        }
        void run(partnerIds.value);
    };
    watch(key, reload, { immediate: true });
    return { byPartner, loading, failed, reload };
}
