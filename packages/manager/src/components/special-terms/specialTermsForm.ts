import { datePeriodError } from '@mivend/ui-kit';
import type { DiscountGrantInput } from '../../api/discounts';
import type { DiscountGrantDraftInput } from '../../api/generated/graphql';

export interface SpecialTermsFormState {
    title: string;
    priceTypeCode: string;
    facetCode: string;
    facetValueCode: string;
    percent: string;
    validFrom: string;
    validTo: string;
    justification: string;
    // The partner the named counterparties belong to; company-wide terms have none.
    partnerId: string;
    counterpartyIds: string[];
    // An empty counterparty list means everybody, so it has to be said, never implied.
    allCustomers: boolean;
    contractCommitmentId: string;
    commitmentExceptionReason: string;
    commitmentMissAction: string;
    allowsBelowFloor: boolean;
}

export type SpecialTermsField =
    | 'title'
    | 'priceTypeCode'
    | 'percent'
    | 'validFrom'
    | 'validTo'
    | 'partnerId'
    | 'counterpartyIds'
    | 'justification';

// Message keys under `specialTerms.form.errors`, by field.
export type SpecialTermsErrors = Partial<Record<SpecialTermsField, string>>;

export const FIELD_ORDER: SpecialTermsField[] = [
    'title',
    'priceTypeCode',
    'percent',
    'validFrom',
    'validTo',
    'partnerId',
    'counterpartyIds',
    'justification',
];

export const COMMITMENT_MISS_ACTIONS = ['do_not_renew', 'stop', 'recalculate', 'target_only'];

const MAX_TITLE = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

export function blankSpecialTermsForm(): SpecialTermsFormState {
    return {
        title: '',
        priceTypeCode: '',
        facetCode: '',
        facetValueCode: '',
        percent: '',
        validFrom: '',
        validTo: '',
        justification: '',
        partnerId: '',
        counterpartyIds: [],
        allCustomers: false,
        contractCommitmentId: '',
        commitmentExceptionReason: '',
        commitmentMissAction: '',
        allowsBelowFloor: false,
    };
}

// A draft only refuses what is filled wrongly; sending also refuses what is missing.
export function validateSpecialTerms(
    form: SpecialTermsFormState,
    mode: 'draft' | 'submit',
    now: number = Date.now(),
): SpecialTermsErrors {
    const errors: SpecialTermsErrors = {};
    const submit = mode === 'submit';
    if (form.title.trim().length > MAX_TITLE) errors.title = 'titleTooLong';
    if (submit && !form.priceTypeCode) errors.priceTypeCode = 'required';
    const percent = Number(form.percent);
    if (form.percent.trim() === '') {
        if (submit) errors.percent = 'required';
    } else if (!Number.isInteger(percent) || percent <= 0 || percent > 100) {
        errors.percent = 'percentRange';
    }
    if (submit && !form.validFrom) errors.validFrom = 'required';
    if (submit && !form.validTo) errors.validTo = 'required';
    if (form.validFrom && form.validTo) {
        if (datePeriodError(form.validFrom, form.validTo)) errors.validTo = 'periodReversed';
        else if (submit && new Date(form.validTo).getTime() < now - DAY_MS) {
            errors.validTo = 'periodEnded';
        }
    }
    if (submit && !form.allCustomers) {
        if (!form.partnerId) errors.partnerId = 'partnerRequired';
        else if (form.counterpartyIds.length === 0) errors.counterpartyIds = 'customersRequired';
    }
    if (submit && !form.justification.trim()) errors.justification = 'required';
    return errors;
}

export function firstErrorField(errors: SpecialTermsErrors): SpecialTermsField | null {
    return FIELD_ORDER.find(field => errors[field]) ?? null;
}

export function toGrantInput(
    form: SpecialTermsFormState,
    supersedesDiscountRuleId: string | null,
): DiscountGrantInput {
    return {
        priceTypeCode: form.priceTypeCode,
        facetCode: form.facetCode || null,
        facetValueCode: form.facetValueCode || null,
        title: form.title.trim() || null,
        percent: Number(form.percent),
        validFrom: new Date(form.validFrom).toISOString(),
        validTo: new Date(form.validTo).toISOString(),
        justification: form.justification,
        supersedesDiscountRuleId,
        counterpartyIds: form.counterpartyIds.length ? form.counterpartyIds : null,
        partnerId: form.partnerId || null,
        contractCommitmentId: form.contractCommitmentId || null,
        commitmentExceptionReason: form.commitmentExceptionReason.trim() || null,
        commitmentMissAction: form.commitmentMissAction || null,
        allowsBelowFloor: form.allowsBelowFloor,
    };
}

// Whatever is filled, nothing more: an empty field travels as null.
export function toDraftInput(
    form: SpecialTermsFormState,
    supersedesDiscountRuleId: string | null,
): DiscountGrantDraftInput {
    const iso = (day: string): string | null => (day ? new Date(day).toISOString() : null);
    return {
        priceTypeCode: form.priceTypeCode || null,
        facetCode: form.facetCode || null,
        facetValueCode: form.facetValueCode || null,
        title: form.title.trim() || null,
        percent: form.percent.trim() ? Number(form.percent) : null,
        validFrom: iso(form.validFrom),
        validTo: iso(form.validTo),
        justification: form.justification || null,
        supersedesDiscountRuleId,
        counterpartyIds: form.counterpartyIds,
        partnerId: form.partnerId || null,
        contractCommitmentId: form.contractCommitmentId || null,
        commitmentExceptionReason: form.commitmentExceptionReason.trim() || null,
        commitmentMissAction: form.commitmentMissAction || null,
        allowsBelowFloor: form.allowsBelowFloor,
    };
}
