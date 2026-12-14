import { onMounted, ref, watch, type Ref } from 'vue';
import { fetchPartnerMemberships, type PartnerMembershipItem } from '../api/territories';

export interface PartnerTerritoriesState {
    items: Ref<PartnerMembershipItem[]>;
    totalItems: Ref<number>;
    failed: Ref<boolean>;
    reload: () => Promise<void>;
}

// The current territories of the partner, only in the territories the caller sees.
export function usePartnerTerritories(
    partnerId: Ref<string>,
    take: number,
): PartnerTerritoriesState {
    const items = ref<PartnerMembershipItem[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);

    async function reload(): Promise<void> {
        try {
            const result = await fetchPartnerMemberships(partnerId.value, take);
            items.value = result.items;
            totalItems.value = result.totalItems;
            failed.value = false;
        } catch (e) {
            console.warn('[partners] could not load the territories:', e);
            failed.value = true;
        }
    }

    watch(partnerId, () => void reload());
    onMounted(reload);

    return { items, totalItems, failed, reload };
}
