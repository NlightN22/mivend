import { onMounted, ref, type Ref } from 'vue';
import { fetchLiveTermsOfContract, type ContractRelatedTerms } from '../api/contractRelatedTerms';

// The live special terms filed under a contract, so editing it warns before it surprises them.
export function useContractRelatedTerms(
    contractNumber: string | null,
    counterpartyId: string,
): {
    terms: Ref<ContractRelatedTerms>;
    failed: Ref<boolean>;
} {
    const terms = ref<ContractRelatedTerms>({ total: 0, numbers: [] });
    const failed = ref(false);
    onMounted(async () => {
        if (!contractNumber) return;
        try {
            terms.value = await fetchLiveTermsOfContract(contractNumber, counterpartyId);
        } catch (e) {
            failed.value = true;
            console.warn('[contracts] could not read the related terms:', e);
        }
    });
    return { terms, failed };
}
