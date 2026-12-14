import { ref } from 'vue';
import { adminApi } from '../../api/client';
import { NonCreditContractTypesDocument } from '../../api/generated/graphql';
import { te, tr } from '../../utils/lazyLabels';

// A type value without a translation is shown as the ERP sends it.
export function contractTypeLabel(code: string): string {
    const key = `contracts.types.${code}`;
    return te(key) ? tr(key) : code;
}

// The server's configured non-credit types, loaded once and shared by the filter and the form.
export const nonCreditTypes = ref<string[]>([]);
let pending: Promise<void> | null = null;

export function loadNonCreditTypes(): Promise<void> {
    pending ??= adminApi(NonCreditContractTypesDocument)
        .then(result => {
            nonCreditTypes.value = result.nonCreditContractTypes;
        })
        .catch(() => {
            pending = null;
        });
    return pending;
}
