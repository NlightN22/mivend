import { onMounted, ref, type Ref } from 'vue';
import { fetchContractCommitments, type CommitmentView } from '../api/contractCommitments';

export interface ContractCommitmentsState {
    items: Ref<CommitmentView[]>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => Promise<void>;
}

// An unavailable consumption fails the whole read on the server: the section says so, it never shows zeros.
export function useContractCommitments(contractId: () => string): ContractCommitmentsState {
    const items = ref<CommitmentView[]>([]);
    const loading = ref(true);
    const failed = ref(false);

    async function reload(): Promise<void> {
        loading.value = true;
        failed.value = false;
        try {
            items.value = await fetchContractCommitments(contractId());
        } catch (e) {
            console.warn('[contract] could not load the commitments:', e);
            items.value = [];
            failed.value = true;
        } finally {
            loading.value = false;
        }
    }
    onMounted(reload);

    return { items, loading, failed, reload };
}
