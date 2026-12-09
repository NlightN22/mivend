import { ref, type Ref } from 'vue';
import type { ContractLookups } from './useContractLookups';
import { useRouter } from 'vue-router';
import {
    fetchContractSettings,
    fetchCounterpartyContractTerms,
    type ContractSettings,
    type ContractView,
} from '../api/contracts';
import { useContractLookups } from './useContractLookups';

interface CustomerContractTerms {
    lookups: ContractLookups;
    terms: Ref<Map<string, ContractView>>;
    settings: Ref<ContractSettings | null>;
    creating: Ref<boolean>;
    loadTerms: () => Promise<void>;
    startCreate: () => Promise<void>;
    created: (c: ContractView) => Promise<void>;
}

// The term data of a customer's contracts next to the scan list, and the create flow.
export function useCustomerContractTerms(counterpartyId: () => string): CustomerContractTerms {
    const router = useRouter();
    const lookups = useContractLookups();
    const terms = ref<Map<string, ContractView>>(new Map());
    const settings = ref<ContractSettings | null>(null);
    const creating = ref(false);

    async function loadTerms(): Promise<void> {
        try {
            const list = await fetchCounterpartyContractTerms(counterpartyId());
            terms.value = new Map(list.map(c => [c.id, c]));
        } catch {
            terms.value = new Map();
        }
    }
    async function startCreate(): Promise<void> {
        settings.value = await fetchContractSettings();
        creating.value = true;
    }
    async function created(c: ContractView): Promise<void> {
        creating.value = false;
        await router.push(`/contracts/${c.id}`);
    }

    return { lookups, terms, settings, creating, loadTerms, startCreate, created };
}
