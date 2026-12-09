import { onMounted, ref, type Ref } from 'vue';
import { fetchContractAmendments, type ContractAmendmentView } from '../api/contracts';

export interface ContractAmendmentsState {
    items: Ref<ContractAmendmentView[]>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => Promise<void>;
}

export function useContractAmendments(contractId: () => string): ContractAmendmentsState {
    const items = ref<ContractAmendmentView[]>([]);
    const loading = ref(true);
    const failed = ref(false);

    async function reload(): Promise<void> {
        loading.value = true;
        failed.value = false;
        try {
            items.value = await fetchContractAmendments(contractId());
        } catch (e) {
            console.warn('[contract] could not load the amendments:', e);
            failed.value = true;
        } finally {
            loading.value = false;
        }
    }
    onMounted(reload);

    return { items, loading, failed, reload };
}
