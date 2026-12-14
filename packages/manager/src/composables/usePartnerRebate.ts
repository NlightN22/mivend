import { computed, ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchPartnerRebateCard, type PartnerRebateCard } from '../api/partnerRebateCard';

export function usePartnerRebate(partnerUuid: Ref<string>) {
    const card = shallowRef<PartnerRebateCard | null>(null);
    const failed = ref(false);
    const { loading, run, cancel } = useLatestRequest(
        async (uuid: string): Promise<PartnerRebateCard | null> => {
            try {
                return await fetchPartnerRebateCard(uuid);
            } catch (e) {
                console.warn('[partners] could not load the rebate card:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            card.value = result;
        },
    );
    const reload = (): void => {
        if (!partnerUuid.value) {
            cancel();
            failed.value = false;
            card.value = null;
            return;
        }
        void run(partnerUuid.value);
    };
    watch(partnerUuid, reload, { immediate: true });
    return { card: computed(() => card.value), loading, failed, reload };
}
