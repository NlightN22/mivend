import { ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchRebateSettlementCard, type RebateSettlementCard } from '../api/rebate';

export function useRebateSettlementCard(uuid: Ref<string>) {
    const card = shallowRef<RebateSettlementCard | null>(null);
    const failed = ref(false);
    const { loading, run, cancel } = useLatestRequest(
        async (id: string): Promise<{ card: RebateSettlementCard | null } | null> => {
            try {
                return { card: await fetchRebateSettlementCard(id) };
            } catch (e) {
                console.warn('[commercial-terms] could not load the settlement:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            card.value = result?.card ?? null;
        },
    );
    const reload = (): void => {
        cancel();
        void run(uuid.value);
    };
    watch(uuid, reload, { immediate: true });
    return { card, loading, failed, reload };
}
