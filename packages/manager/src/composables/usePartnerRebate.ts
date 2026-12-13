import { computed, ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchRebateAgreements,
    fetchRebateProgress,
    fetchRebateSettlements,
    type RebateAgreement,
    type RebateProgress,
    type RebateSettlement,
} from '../api/rebate';
import { pickCurrentAgreement } from '../utils/rebateView';

interface RebateCard {
    agreements: RebateAgreement[];
    current: RebateAgreement | null;
    progress: RebateProgress | null;
    settlements: RebateSettlement[];
}

const EMPTY: RebateCard = { agreements: [], current: null, progress: null, settlements: [] };

// One atomic read: the agreements, then the progress and settlements of the one the card leads with.
export function usePartnerRebate(partnerUuid: Ref<string>, enabled: () => boolean) {
    const card = shallowRef<RebateCard>(EMPTY);
    const failed = ref(false);
    const { loading, run, cancel } = useLatestRequest(
        async (uuid: string): Promise<RebateCard | null> => {
            try {
                const agreements = await fetchRebateAgreements(uuid);
                const current = pickCurrentAgreement(agreements);
                if (!current) return { ...EMPTY, agreements };
                const live = current.status === 'active' || current.status === 'suspended';
                const [progress, settlements] = await Promise.all([
                    live ? fetchRebateProgress(current.uuid) : Promise.resolve(null),
                    fetchRebateSettlements(current.uuid),
                ]);
                return { agreements, current, progress, settlements };
            } catch (e) {
                console.warn('[partners] could not load the rebate card:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            card.value = result ?? EMPTY;
        },
    );
    const reload = (): void => {
        if (!enabled() || !partnerUuid.value) {
            cancel();
            failed.value = false;
            card.value = EMPTY;
            return;
        }
        void run(partnerUuid.value);
    };
    watch(partnerUuid, reload, { immediate: true });
    return { card: computed(() => card.value), loading, failed, reload };
}
