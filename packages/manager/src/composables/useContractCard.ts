import { onMounted, ref, type Ref } from 'vue';
import { fetchCustomerById } from '../api/customers';
import {
    fetchContract,
    fetchContractSettings,
    type ContractSettings,
    type ContractView,
} from '../api/contracts';
import type { CardPartner } from '../utils/counterpartyCard';
import { useCounterpartyCardLocation } from './useCounterpartyCardLocation';

export interface ContractCardState {
    contract: Ref<ContractView | null>;
    counterpartyName: Ref<string>;
    partner: Ref<CardPartner | null>;
    settings: Ref<ContractSettings>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => Promise<void>;
    replace: (contract: ContractView) => void;
}

export function useContractCard(id: () => string): ContractCardState {
    const contract = ref<ContractView | null>(null);
    const counterpartyName = ref('');
    const partner = ref<CardPartner | null>(null);
    const location = useCounterpartyCardLocation();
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
            partner.value = location.partnerOf(owner?.currentPartner);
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
        partner,
        settings,
        loading,
        failed,
        reload,
        replace: next => {
            contract.value = next;
        },
    };
}
