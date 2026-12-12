import { onMounted, ref, watch, type Ref } from 'vue';
import { fetchPartnerSiteCounts, type PartnerSiteCounts } from '../api/partnerSiteCounts';

export function usePartnerSiteCounts(partnerId: Ref<string>): {
    counts: Ref<PartnerSiteCounts | null>;
    failed: Ref<boolean>;
    reload: () => Promise<void>;
} {
    const counts = ref<PartnerSiteCounts | null>(null);
    const failed = ref(false);
    let request = 0;

    async function reload(): Promise<void> {
        const mine = ++request;
        failed.value = false;
        try {
            const result = await fetchPartnerSiteCounts(partnerId.value);
            if (mine === request) counts.value = result;
        } catch (e) {
            if (mine !== request) return;
            console.warn('[partners] could not count the sites:', e);
            failed.value = true;
        }
    }

    watch(partnerId, () => void reload());
    onMounted(() => void reload());

    return { counts, failed, reload };
}
