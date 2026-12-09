import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { AdminApiError } from '../api/client';
import { renewContract, type ContractSettings, type ContractView } from '../api/contracts';
import {
    endAfterMonths,
    refusalCode,
    renewalRefusal,
    type RenewalRefusal,
} from '../api/contractRules';

export const DEFAULT_RENEWAL_MONTHS = 12;

export interface ContractRenewalState {
    mode: Ref<'months' | 'date'>;
    months: ComputedRef<number>;
    validTo: Ref<string>;
    newEnd: ComputedRef<string | null>;
    refusal: ComputedRef<RenewalRefusal | null>;
    saving: Ref<boolean>;
    serverRefusal: Ref<RenewalRefusal | 'other' | null>;
    submit: () => Promise<ContractView | null>;
}

// One click renews by the default months; the explicit end date is the alternative.
export function useContractRenewal(
    contract: ContractView,
    settings: ContractSettings,
): ContractRenewalState {
    const mode = ref<'months' | 'date'>('months');
    const validTo = ref('');
    const saving = ref(false);
    const serverRefusal = ref<RenewalRefusal | 'other' | null>(null);
    const months = computed(() => Math.min(DEFAULT_RENEWAL_MONTHS, settings.maxTermMonths));

    const newEnd = computed(() => {
        if (mode.value === 'date') return validTo.value || null;
        return contract.validTo ? endAfterMonths(contract.validTo, months.value) : null;
    });
    const refusal = computed(() =>
        mode.value === 'date' && !validTo.value
            ? null
            : renewalRefusal(contract, newEnd.value, settings.maxTermMonths),
    );

    async function submit(): Promise<ContractView | null> {
        serverRefusal.value = null;
        if (refusal.value || (mode.value === 'date' && !validTo.value)) return null;
        saving.value = true;
        try {
            return await renewContract(
                contract.id,
                mode.value === 'months' ? { termMonths: months.value } : { validTo: validTo.value },
            );
        } catch (e) {
            serverRefusal.value =
                e instanceof AdminApiError ? (refusalCode(e.message) ?? 'other') : 'other';
            return null;
        } finally {
            saving.value = false;
        }
    }

    return { mode, months, validTo, newEnd, refusal, saving, serverRefusal, submit };
}
