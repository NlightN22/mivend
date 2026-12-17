import { ref, watch, type Ref } from 'vue';
import { fetchCounterpartyContractTerms, type ContractView } from '../api/contracts';
import { usePartnerCounterpartyOptions } from './usePartnerCounterpartyOptions';

export interface PartnerCreditContractPicker {
    counterpartyId: Ref<string>;
    search: Ref<string>;
    options: ReturnType<typeof usePartnerCounterpartyOptions>['customerOptions'];
    contracts: Ref<ContractView[]>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    counterpartyName: () => string;
}

// One counterparty of the partner at a time, searched on the server; its contracts are listed to add as lines.
export function usePartnerCreditContractPicker(
    partnerId: () => string,
): PartnerCreditContractPicker {
    const counterpartyId = ref('');
    const contracts = ref<ContractView[]>([]);
    const loading = ref(false);
    const failed = ref(false);
    const { customerSearch, customerOptions, remember } = usePartnerCounterpartyOptions(
        () => (counterpartyId.value ? [counterpartyId.value] : []),
        partnerId,
    );

    let seq = 0;
    watch(counterpartyId, async id => {
        const mine = ++seq;
        contracts.value = [];
        failed.value = false;
        if (!id) return;
        remember(customerOptions.value.filter(o => o.value === id));
        loading.value = true;
        try {
            const list = await fetchCounterpartyContractTerms(id);
            if (mine === seq) contracts.value = list.filter(c => c.isActive);
        } catch (e) {
            if (mine !== seq) return;
            console.warn('[partners] could not load the counterparty contracts:', e);
            failed.value = true;
        } finally {
            if (mine === seq) loading.value = false;
        }
    });

    return {
        counterpartyId,
        search: customerSearch,
        options: customerOptions,
        contracts,
        loading,
        failed,
        counterpartyName: () =>
            customerOptions.value.find(o => o.value === counterpartyId.value)?.label ?? '',
    };
}
