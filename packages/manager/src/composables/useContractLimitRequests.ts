import { onMounted, ref, type Ref } from 'vue';
import { fetchLimitChangeRequests, type LimitChangeRequestView } from '../api/contractLimitChange';

export interface ContractLimitRequestsState {
    items: Ref<LimitChangeRequestView[]>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => Promise<void>;
}

export function useContractLimitRequests(
    contractId: () => string,
    enabled: () => boolean,
): ContractLimitRequestsState {
    const items = ref<LimitChangeRequestView[]>([]);
    const loading = ref(enabled());
    const failed = ref(false);

    async function reload(): Promise<void> {
        if (!enabled()) return;
        loading.value = true;
        failed.value = false;
        try {
            items.value = await fetchLimitChangeRequests(contractId());
        } catch (e) {
            console.warn('[contract] could not load the limit change requests:', e);
            failed.value = true;
        } finally {
            loading.value = false;
        }
    }
    onMounted(reload);

    return { items, loading, failed, reload };
}
