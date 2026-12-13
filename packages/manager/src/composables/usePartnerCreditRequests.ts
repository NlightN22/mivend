import { onMounted, ref, type Ref } from 'vue';
import {
    fetchPartnerCreditRequests,
    type PartnerCreditRequestView,
} from '../api/partnerCreditChange';

export interface PartnerCreditRequestsState {
    items: Ref<PartnerCreditRequestView[]>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => Promise<void>;
}

export function usePartnerCreditRequests(partnerId: () => string): PartnerCreditRequestsState {
    const items = ref<PartnerCreditRequestView[]>([]);
    const loading = ref(true);
    const failed = ref(false);

    async function reload(): Promise<void> {
        loading.value = true;
        failed.value = false;
        try {
            items.value = await fetchPartnerCreditRequests(partnerId());
        } catch (e) {
            console.warn('[partners] could not load the credit change requests:', e);
            failed.value = true;
        } finally {
            loading.value = false;
        }
    }
    onMounted(reload);

    return { items, loading, failed, reload };
}
