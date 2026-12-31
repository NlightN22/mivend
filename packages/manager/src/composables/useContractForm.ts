import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { i18n } from '../i18n';
import {
    createContract,
    updateContract,
    type ContractSettings,
    type ContractView,
} from '../api/contracts';
import { AdminApiError } from '../api/client';
import {
    changedFields,
    distinctValues,
    renewalProblem,
    termProblem,
    type ContractValues,
    type PortalField,
} from '../api/contractRules';
import { equipmentProblem, majorOf, minorOf } from '../api/contractEquipment';

export interface ContractFormFields {
    name: string;
    priceTypeId: string;
    contractKind: string;
    paymentKind: string;
    paymentDelayDays: string;
    brandManufacturerId: string;
    validFrom: string;
    validTo: string;
    isActive: boolean;
    autoRenewal: boolean;
    renewalNoticeDays: string;
    equipmentValue: string;
    equipmentWriteOffPercent: string;
    organizationId: string;
    currency: string;
    contractType: string;
    settlementMode: string;
    contractDate: string;
}

export interface ContractFormOptions {
    contractKinds: string[];
    paymentKinds: string[];
    contractTypes: string[];
}

const CREATE_REQUIRED = [
    'name',
    'organizationId',
    'currency',
    'contractType',
    'paymentKind',
    'contractDate',
] as const;

const BLANK: ContractFormFields = {
    name: '',
    priceTypeId: '',
    contractKind: '',
    paymentKind: '',
    paymentDelayDays: '',
    brandManufacturerId: '',
    validFrom: '',
    validTo: '',
    isActive: true,
    autoRenewal: false,
    renewalNoticeDays: '',
    equipmentValue: '',
    equipmentWriteOffPercent: '',
    organizationId: '',
    currency: '',
    contractType: '',
    settlementMode: 'by-orders',
    contractDate: '',
};

const t = (key: string, named?: Record<string, unknown>): string =>
    i18n.global.t(`contracts.form.${key}`, named ?? {});

// Kinds and the currency are ERP values; they are offered from what the customer's other contracts already use.
export function formOptions(siblings: ContractView[]): ContractFormOptions {
    const rows = siblings as unknown as { [key: string]: unknown }[];
    return {
        contractKinds: distinctValues(rows, 'contractKind'),
        paymentKinds: distinctValues(rows, 'paymentKind'),
        contractTypes: distinctValues(rows, 'contractType'),
    };
}

export function fieldsOf(contract: ContractView): ContractFormFields {
    return {
        name: contract.name ?? '',
        priceTypeId: contract.priceTypeId,
        contractKind: contract.contractKind,
        paymentKind: contract.paymentKind ?? '',
        paymentDelayDays:
            contract.paymentDelayDays === null ? '' : String(contract.paymentDelayDays),
        brandManufacturerId: contract.brandManufacturerId ?? '',
        validFrom: contract.validFrom ?? '',
        validTo: contract.validTo ?? '',
        isActive: contract.isActive,
        autoRenewal: contract.autoRenewal,
        renewalNoticeDays:
            contract.renewalNoticeDays === null ? '' : String(contract.renewalNoticeDays),
        equipmentValue: majorOf(contract.equipmentValueMinor ?? null),
        equipmentWriteOffPercent: contract.equipmentWriteOffPercent ?? '',
        organizationId: contract.organizationId,
        currency: contract.currency ?? '',
        contractType: contract.contractType,
        settlementMode: contract.settlementMode ?? 'by-orders',
        contractDate: contract.contractDate ?? '',
    };
}

const portalValues = (f: ContractFormFields): ContractValues => ({
    name: f.name.trim() || null,
    priceTypeId: f.priceTypeId,
    contractKind: f.contractKind,
    paymentKind: f.paymentKind || null,
    paymentDelayDays: f.paymentDelayDays === '' ? null : Number(f.paymentDelayDays),
    brandManufacturerId: f.brandManufacturerId || null,
    validFrom: f.validFrom || null,
    validTo: f.validTo || null,
    isActive: f.isActive,
    autoRenewal: f.autoRenewal,
    renewalNoticeDays: f.autoRenewal ? Number(f.renewalNoticeDays) : null,
    equipmentValueMinor: minorOf(f.equipmentValue),
    equipmentWriteOffPercent: f.equipmentWriteOffPercent.trim() || null,
});

export interface ContractFormState {
    fields: Ref<ContractFormFields>;
    reason: Ref<string>;
    errors: ComputedRef<Record<string, string>>;
    submitted: Ref<boolean>;
    changed: ComputedRef<PortalField[]>;
    needsReason: ComputedRef<boolean>;
    saving: Ref<boolean>;
    failure: Ref<string>;
    submit: () => Promise<ContractView | null>;
}

export function useContractForm(
    source: { contract: ContractView } | { counterpartyId: string },
    settings: ContractSettings,
): ContractFormState {
    const existing = 'contract' in source ? source.contract : null;
    const original = existing ? fieldsOf(existing) : null;
    const fields = ref<ContractFormFields>(original ? { ...original } : { ...BLANK });
    const reason = ref('');
    const saving = ref(false);
    const failure = ref('');
    const submitted = ref(false);

    const changed = computed(() =>
        original ? changedFields(portalValues(original), portalValues(fields.value)) : [],
    );
    const needsReason = computed(() => existing !== null && changed.value.length > 0);

    const errors = computed(() => {
        const e: Record<string, string> = {};
        const f = fields.value;
        const required = (key: keyof ContractFormFields): void => {
            if (f[key] === '') e[key] = t('required');
        };
        required('priceTypeId');
        required('contractKind');
        if (!existing) {
            for (const key of CREATE_REQUIRED) required(key);
        }
        const problem = termProblem(f.validFrom, f.validTo, settings.maxTermMonths);
        if (problem) e.term = t(problem, { months: settings.maxTermMonths });
        if (renewalProblem(f.autoRenewal, f.renewalNoticeDays))
            e.renewalNoticeDays = t('noticeRequired');
        const equipment = equipmentProblem(f);
        if (equipment) e.equipment = t(equipment);
        if (f.paymentDelayDays !== '' && !/^\d+$/.test(f.paymentDelayDays))
            e.paymentDelayDays = t('required');
        if (submitted.value && needsReason.value && !reason.value.trim())
            e.reason = t('reasonRequired');
        return e;
    });

    async function submit(): Promise<ContractView | null> {
        submitted.value = true;
        failure.value = '';
        if (Object.keys(errors.value).length > 0) return null;
        if (existing && changed.value.length === 0) {
            failure.value = t('nothingChanged');
            return null;
        }
        saving.value = true;
        try {
            const f = fields.value;
            const delay = f.paymentDelayDays === '' ? null : Number(f.paymentDelayDays);
            if (existing) {
                return await updateContract({
                    id: existing.id,
                    expectedVersion: existing.version,
                    name: f.name.trim(),
                    priceTypeId: f.priceTypeId,
                    contractKind: f.contractKind,
                    paymentKind: f.paymentKind || null,
                    paymentDelayDays: delay,
                    brandManufacturerId: f.brandManufacturerId || null,
                    validFrom: f.validFrom,
                    validTo: f.validTo,
                    isActive: f.isActive,
                    autoRenewal: f.autoRenewal,
                    renewalNoticeDays: f.autoRenewal ? Number(f.renewalNoticeDays) : null,
                    equipmentValueMinor: minorOf(f.equipmentValue),
                    equipmentWriteOffPercent: f.equipmentWriteOffPercent.trim() || null,
                    reason: reason.value.trim(),
                });
            }
            return await createContract({
                counterpartyId: (source as { counterpartyId: string }).counterpartyId,
                name: f.name.trim(),
                organizationId: f.organizationId,
                contractDate: f.contractDate,
                validFrom: f.validFrom,
                validTo: f.validTo,
                priceTypeId: f.priceTypeId,
                paymentKind: f.paymentKind,
                contractType: f.contractType,
                contractKind: f.contractKind,
                settlementMode: f.settlementMode,
                currency: f.currency,
                paymentDelayDays: delay,
                brandManufacturerId: f.brandManufacturerId || null,
                isActive: f.isActive,
            });
        } catch (e) {
            failure.value = e instanceof AdminApiError ? e.message : t('saveFailed');
            return null;
        } finally {
            saving.value = false;
        }
    }

    return { fields, reason, errors, submitted, changed, needsReason, saving, failure, submit };
}
