import { computed, onMounted, ref, type ComputedRef, type Ref } from 'vue';
import { fetchContractReferenceLists, type ContractReferenceLists } from '../api/contracts';
import { useOrganizationErpFilterOptions } from './useOrganizationFilterOptions';

export interface ContractLookups {
    organizationName: (erpId: string) => string;
    priceTypeName: (externalId: string) => string;
    organizationOptions: ComputedRef<{ value: string; label: string }[]>;
    priceTypeOptions: ComputedRef<{ value: string; label: string }[]>;
    currencyOptions: ComputedRef<{ value: string; label: string }[]>;
    defaultCurrency: Ref<string>;
}

// Small dictionaries; an unknown id is shown as it is.
export function useContractLookups(): ContractLookups {
    const organizations = useOrganizationErpFilterOptions();
    const lists = ref<ContractReferenceLists>({
        priceTypes: [],
        currencies: [],
        defaultCurrency: '',
    });
    const defaultCurrency = ref('');
    onMounted(async () => {
        try {
            lists.value = await fetchContractReferenceLists();
            defaultCurrency.value = lists.value.defaultCurrency;
        } catch (e) {
            console.warn('[contract] could not load the reference lists:', e);
        }
    });
    return {
        organizationName: id => organizations.value.find(o => o.value === id)?.label ?? id,
        priceTypeName: id => lists.value.priceTypes.find(p => p.value === id)?.label ?? id,
        organizationOptions: computed(() => organizations.value),
        priceTypeOptions: computed(() => lists.value.priceTypes),
        currencyOptions: computed(() => lists.value.currencies.map(c => ({ value: c, label: c }))),
        defaultCurrency,
    };
}
