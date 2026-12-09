import { computed, onMounted, type ComputedRef } from 'vue';
import { useOrganizationErpFilterOptions } from './useOrganizationFilterOptions';
import { usePriceTypeNames } from './usePriceTypeNames';

export interface ContractLookups {
    organizationName: (erpId: string) => string;
    priceTypeName: (code: string) => string;
    organizationOptions: ComputedRef<{ value: string; label: string }[]>;
    priceTypeOptions: ComputedRef<{ value: string; label: string }[]>;
}

// Organizations and price types are small dictionaries; an unknown code is shown as it is.
export function useContractLookups(): ContractLookups {
    const organizations = useOrganizationErpFilterOptions();
    const { names, load } = usePriceTypeNames();
    onMounted(() => void load());
    const organizationOptions = computed(() => organizations.value);
    const priceTypeOptions = computed(() =>
        [...names.value].map(([value, label]) => ({ value, label })),
    );
    return {
        organizationName: id => organizations.value.find(o => o.value === id)?.label ?? id,
        priceTypeName: code => names.value.get(code) ?? code,
        organizationOptions,
        priceTypeOptions,
    };
}
