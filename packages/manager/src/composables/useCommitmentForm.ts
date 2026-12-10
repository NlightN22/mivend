import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { i18n } from '../i18n';
import { AdminApiError } from '../api/client';
import {
    createCommitment,
    updateCommitment,
    type CommitmentView,
} from '../api/contractCommitments';
import type { ContractView } from '../api/contracts';
import { validTarget } from '../api/contractRules';

export interface CommitmentFields {
    kind: string;
    scope: string;
    brandManufacturerId: string;
    productCategoryId: string;
    target: string;
    mode: string;
    customPeriod: boolean;
    validFrom: string;
    validTo: string;
}

const t = (key: string, named?: Record<string, unknown>): string =>
    i18n.global.t(`contracts.commitments.form.${key}`, named ?? {});

export interface CommitmentFormState {
    fields: Ref<CommitmentFields>;
    reason: Ref<string>;
    errors: ComputedRef<Record<string, string>>;
    saving: Ref<boolean>;
    failure: Ref<string>;
    submitted: Ref<boolean>;
    submit: () => Promise<CommitmentView | null>;
}

export function useCommitmentForm(
    contract: ContractView,
    existing: CommitmentView | null,
): CommitmentFormState {
    const fields = ref<CommitmentFields>({
        kind: existing?.kind ?? 'amount',
        scope: existing?.scope ?? 'contract',
        brandManufacturerId: existing?.brandManufacturerId ?? '',
        productCategoryId: existing?.productCategoryId ?? '',
        target: existing?.target ?? '',
        mode: existing?.mode ?? 'target',
        customPeriod: Boolean(existing?.validFrom && existing.validTo),
        validFrom: existing?.validFrom ?? contract.validFrom ?? '',
        validTo: existing?.validTo ?? contract.validTo ?? '',
    });
    const reason = ref('');
    const saving = ref(false);
    const failure = ref('');
    const submitted = ref(false);

    const errors = computed(() => {
        const e: Record<string, string> = {};
        const f = fields.value;
        if (!validTarget(f.target, f.kind === 'volume' ? 3 : 2)) e.target = t('targetInvalid');
        if (f.scope === 'brand' && !f.brandManufacturerId) e.brand = t('brandRequired');
        if (f.scope === 'category' && !f.productCategoryId) e.category = t('categoryRequired');
        if (!reason.value.trim()) e.reason = t('reasonRequired');
        return e;
    });

    async function submit(): Promise<CommitmentView | null> {
        submitted.value = true;
        failure.value = '';
        if (Object.keys(errors.value).length > 0) return null;
        saving.value = true;
        const f = fields.value;
        const common = {
            kind: f.kind,
            scope: f.scope,
            brandManufacturerId: f.scope === 'brand' ? f.brandManufacturerId : null,
            productCategoryId: f.scope === 'category' ? f.productCategoryId : null,
            target: f.target.trim(),
            mode: f.mode,
            validFrom: f.customPeriod ? f.validFrom : null,
            validTo: f.customPeriod ? f.validTo : null,
            reason: reason.value.trim(),
        };
        try {
            return existing
                ? await updateCommitment({ id: existing.id, ...common })
                : await createCommitment({ contractId: contract.id, ...common });
        } catch (e) {
            failure.value = e instanceof AdminApiError ? e.message : t('saveFailed');
            return null;
        } finally {
            saving.value = false;
        }
    }

    return { fields, reason, errors, saving, failure, submitted, submit };
}
