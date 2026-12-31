import { computed, onMounted, type Ref } from 'vue';
import { adminApi } from '../api/client';
import { ContractDefaultPriceTypeDocument } from '../api/generated/graphql';
import type { ContractView } from '../api/contracts';
import type { ContractFormFields } from './useContractForm';
import type { ContractLookups } from './useContractLookups';

interface Choice {
    value: string;
    label: string;
}

// The dictionary first, then what the customer's other contracts and this form already carry, so a picker is never blank.
export function useContractChoices(
    siblings: ContractView[],
    lookups: ContractLookups,
    fields: Ref<ContractFormFields>,
): { organizationChoices: Ref<Choice[]>; priceTypeChoices: Ref<Choice[]> } {
    function choices(
        listed: Choice[],
        field: 'organizationId' | 'priceTypeId',
        name: (id: string) => string,
    ): Choice[] {
        const ids = [...siblings.map(c => c[field]), fields.value[field]].filter(Boolean);
        const extra = [...new Set(ids)]
            .filter(id => !listed.some(o => o.value === id))
            .map(id => ({ value: id, label: name(id) }));
        return [...listed, ...extra];
    }
    return {
        organizationChoices: computed(() =>
            choices(lookups.organizationOptions.value, 'organizationId', lookups.organizationName),
        ),
        priceTypeChoices: computed(() =>
            choices(lookups.priceTypeOptions.value, 'priceTypeId', lookups.priceTypeName),
        ),
    };
}

export function useDefaultPriceType(
    counterpartyId: string,
    editing: Ref<boolean>,
    fields: Ref<ContractFormFields>,
): void {
    onMounted(async () => {
        if (editing.value || fields.value.priceTypeId) return;
        const result = await adminApi(ContractDefaultPriceTypeDocument, { counterpartyId }).catch(
            () => null,
        );
        if (result?.contractDefaultPriceType && !fields.value.priceTypeId)
            fields.value.priceTypeId = result.contractDefaultPriceType;
    });
}
