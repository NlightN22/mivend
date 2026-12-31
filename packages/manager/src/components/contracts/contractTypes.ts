import { ref } from 'vue';
import { adminApi } from '../../api/client';
import {
    NoAutoRenewalContractTypesDocument,
    NonCreditContractTypesDocument,
} from '../../api/generated/graphql';
import { te, tr } from '../../utils/lazyLabels';

// A type value without a translation is shown as the ERP sends it.
export function contractTypeLabel(code: string): string {
    const key = `contracts.types.${code}`;
    return te(key) ? tr(key) : code;
}

// The server's configured non-credit types, loaded once and shared by the filter and the form.
export const nonCreditTypes = ref<string[]>([]);
let pending: Promise<void> | null = null;

export const noAutoRenewalTypes = ref<string[]>([]);

export function loadNonCreditTypes(): Promise<void> {
    pending ??= Promise.all([
        adminApi(NonCreditContractTypesDocument),
        adminApi(NoAutoRenewalContractTypesDocument),
    ])
        .then(([credit, renewal]) => {
            nonCreditTypes.value = credit.nonCreditContractTypes;
            noAutoRenewalTypes.value = renewal.noAutoRenewalContractTypes;
        })
        .catch(() => {
            pending = null;
        });
    return pending;
}
