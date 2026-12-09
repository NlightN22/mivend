import { onMounted, ref, type Ref } from 'vue';
import { fetchCustomerById } from '../api/customers';
import {
    fetchContract,
    fetchContractSettings,
    type ContractSettings,
    type ContractView,
} from '../api/contracts';

export interface ContractCardState {
    contract: Ref<ContractView | null>;
    counterpartyName: Ref<string>;
    settings: Ref<ContractSettings>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => Promise<void>;
    replace: (contract: ContractView) => void;
}

export function useContractCard(id: () => string): ContractCardState {
    const contract = ref<ContractView | null>(null);
    const counterpartyName = ref('');
    const settings = ref<ContractSettings>({ maxTermMonths: 12, expiringDays: 30 });
    const loading = ref(true);
    const failed = ref(false);

    async function reload(): Promise<void> {
        loading.value = true;
        failed.value = false;
        try {
            const [card, loaded] = await Promise.all([
                fetchContract(id()),
                fetchContractSettings(),
            ]);
            contract.value = card;
            settings.value = loaded;
            const owner = card ? await fetchCustomerById(card.counterpartyId) : null;
            counterpartyName.value = owner?.shortName ?? '';
        } catch (e) {
            console.warn('[contract] could not load the card:', e);
            failed.value = true;
        } finally {
            loading.value = false;
        }
    }
    onMounted(reload);

    return {
        contract,
        counterpartyName,
        settings,
        loading,
        failed,
        reload,
        replace: next => {
            contract.value = next;
        },
    };
}
