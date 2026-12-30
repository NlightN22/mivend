import { ref, watch, type Ref } from 'vue';
import { fetchDeliverySites, type DeliverySite } from '../api/deliverySites';

export function useDeliverySites(
    counterpartyId: () => string | null,
    enabled: () => boolean,
): Ref<DeliverySite[]> {
    const sites = ref<DeliverySite[]>([]);
    watch(
        [counterpartyId, enabled],
        async ([id, on]) => {
            sites.value = [];
            if (!id || !on) return;
            try {
                sites.value = await fetchDeliverySites(id);
            } catch (e) {
                console.warn('[order] could not load the delivery sites:', e);
            }
        },
        { immediate: true },
    );
    return sites;
}
