import { onMounted, ref, watch, type Ref } from 'vue';
import { fetchPartnerFinance, type PartnerFinanceView } from '../api/partnerFinance';

export interface PartnerFinanceState {
    finance: Ref<PartnerFinanceView | null>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    load: () => Promise<void>;
}

// One batched read feeds the partner totals and the per-counterparty table; a late answer for an earlier partner is dropped.
export function usePartnerFinance(
    partnerId: Ref<string>,
    enabled: Ref<boolean>,
): PartnerFinanceState {
    const finance = ref<PartnerFinanceView | null>(null);
    const loading = ref(false);
    const failed = ref(false);
    let token = 0;

    async function load(): Promise<void> {
        if (!enabled.value) return;
        const mine = ++token;
        loading.value = true;
        failed.value = false;
        try {
            const result = await fetchPartnerFinance(partnerId.value);
            if (mine === token) finance.value = result;
        } catch (e) {
            console.warn('[partners] could not load the partner finance:', e);
            if (mine === token) failed.value = true;
        } finally {
            if (mine === token) loading.value = false;
        }
    }
    watch(partnerId, () => {
        finance.value = null;
        void load();
    });
    onMounted(load);

    return { finance, loading, failed, load };
}
