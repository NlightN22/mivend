import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { i18n } from '../i18n';
import { updateContract, type ContractView } from '../api/contracts';
import { AdminApiError } from '../api/client';

export const LEGAL_KEYS = [
    'signerName',
    'signerBasis',
    'signingChannel',
    'signedOn',
    'templateVersion',
    'vatRatePercent',
    'deliveryTerms',
    'noticeEmail',
    'noticeEdoId',
    'terminatedOn',
    'terminationReason',
] as const;
export type LegalKey = (typeof LEGAL_KEYS)[number];
export type LegalFields = Record<LegalKey, string>;

const t = (key: string): string => i18n.global.t(`contracts.legal.${key}`);

export const legalOf = (c: ContractView): LegalFields =>
    Object.fromEntries(LEGAL_KEYS.map(k => [k, c[k] ?? ''])) as LegalFields;

export interface ContractLegalForm {
    fields: Ref<LegalFields>;
    reason: Ref<string>;
    errors: ComputedRef<Record<string, string>>;
    saving: Ref<boolean>;
    failure: Ref<string>;
    submit: () => Promise<ContractView | null>;
}

export function useContractLegalForm(contract: ContractView): ContractLegalForm {
    const original = legalOf(contract);
    const fields = ref<LegalFields>({ ...original });
    const reason = ref('');
    const saving = ref(false);
    const failure = ref('');
    const submitted = ref(false);
    const norm = (k: LegalKey, v: string): string =>
        k === 'vatRatePercent' && v.trim() !== ''
            ? Number(v.trim().replace(',', '.')).toFixed(2)
            : v.trim();
    const changed = computed(() =>
        LEGAL_KEYS.filter(k => norm(k, fields.value[k]) !== norm(k, original[k])),
    );

    const errors = computed(() => {
        const e: Record<string, string> = {};
        const f = fields.value;
        if (f.noticeEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.noticeEmail.trim()))
            e.noticeEmail = t('invalidEmail');
        const vat = f.vatRatePercent.trim();
        if (vat && !(/^\d{1,3}([.,]\d{1,2})?$/.test(vat) && Number(vat.replace(',', '.')) <= 100))
            e.vatRatePercent = t('invalidVat');
        if (submitted.value && !reason.value.trim()) e.reason = t('reasonRequired');
        return e;
    });

    async function submit(): Promise<ContractView | null> {
        submitted.value = true;
        failure.value = '';
        if (Object.keys(errors.value).length > 0) return null;
        if (changed.value.length === 0) {
            failure.value = t('nothingChanged');
            return null;
        }
        saving.value = true;
        try {
            const values = Object.fromEntries(
                changed.value.map(k => [
                    k,
                    k === 'vatRatePercent'
                        ? fields.value[k].trim().replace(',', '.')
                        : fields.value[k].trim(),
                ]),
            );
            return await updateContract({
                id: contract.id,
                expectedVersion: contract.version,
                ...values,
                reason: reason.value.trim(),
            });
        } catch (e) {
            failure.value = e instanceof AdminApiError ? e.message : t('saveFailed');
            return null;
        } finally {
            saving.value = false;
        }
    }

    return { fields, reason, errors, saving, failure, submit };
}
