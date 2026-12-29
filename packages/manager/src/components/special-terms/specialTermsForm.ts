import { datePeriodError } from '@mivend/ui-kit';
import { capProblems, type SpecialTermsCaps } from 'shared/src/special-terms-caps';
import type { DocumentTemplate } from '../../api/documentTemplates';
import { templateErrors, type TemplateKeys } from '../../utils/documentTemplate';
import type { DiscountGrantInput } from '../../api/discounts';
import type { DiscountGrantDraftInput } from '../../api/generated/graphql';
import { toMinorUnits } from './benefit';
import type { LadderForm } from '../../utils/ladderForm';
import {
    blankLadderFields,
    ladderInput,
    stepsError,
    topStepPercent,
    usesSteps,
} from './specialTermsLadder';

export interface SpecialTermsFormState {
    templateUuid: string;
    title: string;
    priceTypeCode: string;
    facetCode: string;
    facetValueCode: string;
    percent: string;
    // Threshold steps replace the flat percent of an additional discount.
    steps: boolean;
    ladder: LadderForm;
    benefitType: string;
    // Decimal text in the channel currency.
    fixedPrice: string;
    currencyCode: string;
    // Chosen products of a fixed price, instead of a product group.
    productIds: string[];
    validFrom: string;
    validTo: string;
    justification: string;
    // The partner the named counterparties belong to.
    partnerId: string;
    counterpartyIds: string[];
    commitmentLevel: string;
    contractCommitmentId: string;
    commitmentExceptionReason: string;
    commitmentMissAction: string;
    allowsBelowFloor: boolean;
}

export type SpecialTermsField =
    | 'templateUuid'
    | 'commitmentLevel'
    | 'contractCommitmentId'
    | 'title'
    | 'priceTypeCode'
    | 'percent'
    | 'ladder'
    | 'fixedPrice'
    | 'productIds'
    | 'validFrom'
    | 'validTo'
    | 'partnerId'
    | 'counterpartyIds'
    | 'justification';

// Message keys under `specialTerms.form.errors`, by field.
export type SpecialTermsErrors = Partial<Record<SpecialTermsField, string>>;

export const FIELD_ORDER: SpecialTermsField[] = [
    'templateUuid',
    'title',
    'priceTypeCode',
    'percent',
    'ladder',
    'fixedPrice',
    'productIds',
    'validFrom',
    'validTo',
    'partnerId',
    'counterpartyIds',
    'commitmentLevel',
    'contractCommitmentId',
    'justification',
];

export const TEMPLATE_KEYS: TemplateKeys = {
    discountPercent: 'percent',
    fixedPrice: 'fixedPrice',
    commitment: 'contractCommitmentId',
    basis: 'justification',
};

export interface TemplateCheck {
    required: boolean;
    selected: DocumentTemplate | null;
}

export const COMMITMENT_MISS_ACTIONS = ['do_not_renew', 'stop', 'recalculate', 'target_only'];

const MAX_TITLE = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

export function blankSpecialTermsForm(): SpecialTermsFormState {
    return {
        templateUuid: '',
        title: '',
        priceTypeCode: '',
        facetCode: '',
        facetValueCode: '',
        percent: '',
        ...blankLadderFields(),
        benefitType: 'additional-discount',
        fixedPrice: '',
        currencyCode: '',
        productIds: [],
        validFrom: '',
        validTo: '',
        justification: '',
        partnerId: '',
        counterpartyIds: [],
        commitmentLevel: '',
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
    template: TemplateCheck = { required: false, selected: null },
    caps: SpecialTermsCaps | null = null,
): SpecialTermsErrors {
    const errors: SpecialTermsErrors = {};
    const submit = mode === 'submit';
    if (submit && template.required && !template.selected) errors.templateUuid = 'required';
    if (form.title.trim().length > MAX_TITLE) errors.title = 'titleTooLong';
    if (submit && !form.priceTypeCode) errors.priceTypeCode = 'required';
    const fixed = form.benefitType === 'fixed-price';
    if (fixed) {
        if (!form.fixedPrice.trim()) {
            if (submit) errors.fixedPrice = 'required';
        } else if (toMinorUnits(form.fixedPrice) === null) errors.fixedPrice = 'priceRange';
        if (submit && !form.productIds.length && !form.facetValueCode) {
            errors.productIds = 'productsRequired';
        }
    }
    const percent = Number(form.percent);
    const steps = usesSteps(form);
    if (steps) {
        const rule = template.selected?.fieldRules.find(r => r.field === 'discountPercent');
        const failed = stepsError(form, mode, { min: rule?.min ?? null, max: rule?.max ?? null });
        if (failed) errors.ladder = failed;
    } else if (fixed) {
        // A fixed price has no percent.
    } else if (form.percent.trim() === '') {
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
    if (submit) {
        if (!form.partnerId) errors.partnerId = 'partnerRequired';
        else if (form.counterpartyIds.length === 0) errors.counterpartyIds = 'customersRequired';
    }
    if (submit && !form.justification.trim()) errors.justification = 'required';
    Object.assign(errors, levelErrors(form, submit, caps));
    const broken = templateErrors(
        template.selected,
        TEMPLATE_KEYS,
        { ...form },
        steps ? 'ladder' : form.benefitType,
        mode,
    );
    return { ...broken, ...errors };
}

// The same rules the server enforces: the level matches the commitment link, and the caps of the level hold.
function levelErrors(
    form: SpecialTermsFormState,
    submit: boolean,
    caps: SpecialTermsCaps | null,
): SpecialTermsErrors {
    const errors: SpecialTermsErrors = {};
    const level = form.commitmentLevel;
    if (submit && !level) errors.commitmentLevel = 'levelRequired';
    if (level === 'none' && form.contractCommitmentId) errors.commitmentLevel = 'levelNoneWithLink';
    if (submit && level === 'customer-signed' && !form.contractCommitmentId) {
        errors.commitmentLevel = 'levelSignedNeedsLink';
    }
    if (!caps) return errors;
    const capped = form.benefitType !== 'markup' && form.benefitType !== 'fixed-price';
    const found = capProblems(
        {
            commitmentLevel: level,
            percent: capped ? flatOrTopPercent(form) : null,
            validFrom: form.validFrom || null,
            validTo: form.validTo || null,
        },
        caps,
    );
    if (found.some(p => p.kind === 'percent')) errors.percent = 'percentAboveCap';
    if (found.some(p => p.kind === 'duration')) errors.validTo = 'termAboveMaximum';
    return errors;
}

const flatOrTopPercent = (form: SpecialTermsFormState): number | null =>
    usesSteps(form)
        ? topStepPercent(form.ladder)
        : form.percent.trim()
          ? Number(form.percent)
          : null;

export function firstErrorField(errors: SpecialTermsErrors): SpecialTermsField | null {
    return FIELD_ORDER.find(field => errors[field]) ?? null;
}

type BenefitInput = Pick<
    DiscountGrantInput,
    | 'benefitType'
    | 'percent'
    | 'fixedPrice'
    | 'currencyCode'
    | 'productIds'
    | 'facetCode'
    | 'facetValueCode'
    | 'ladder'
>;

// The percent or the price, whichever the kind of benefit has.
function benefitInput(form: SpecialTermsFormState, mode: 'draft' | 'submit'): BenefitInput {
    const fixed = form.benefitType === 'fixed-price';
    const products = fixed && form.productIds.length ? form.productIds : null;
    return {
        benefitType: form.benefitType,
        // The form takes the size of a markup, the server a negative percent.
        ladder: ladderInput(form, mode),
        percent:
            fixed || usesSteps(form) || !form.percent.trim()
                ? null
                : (form.benefitType === 'markup' ? -1 : 1) * Number(form.percent),
        fixedPrice: fixed ? toMinorUnits(form.fixedPrice) : null,
        currencyCode: fixed ? form.currencyCode || null : null,
        productIds: products,
        facetCode: (!products && form.facetCode) || null,
        facetValueCode: (!products && form.facetValueCode) || null,
    };
}

export function toGrantInput(
    form: SpecialTermsFormState,
    supersedesDiscountRuleId: string | null,
): DiscountGrantInput {
    return {
        templateUuid: form.templateUuid || null,
        priceTypeCode: form.priceTypeCode,
        ...benefitInput(form, 'submit'),
        title: form.title.trim() || null,
        validFrom: new Date(form.validFrom).toISOString(),
        validTo: new Date(form.validTo).toISOString(),
        justification: form.justification,
        supersedesDiscountRuleId,
        counterpartyIds: form.counterpartyIds.length ? form.counterpartyIds : null,
        partnerId: form.partnerId || null,
        commitmentLevel: form.commitmentLevel || null,
        contractCommitmentId: form.contractCommitmentId || null,
        commitmentExceptionReason: form.commitmentExceptionReason.trim() || null,
        commitmentMissAction: form.commitmentMissAction || null,
        allowsBelowFloor: form.benefitType !== 'markup' && form.allowsBelowFloor,
    };
}

// Whatever is filled, nothing more: an empty field travels as null.
export function toDraftInput(
    form: SpecialTermsFormState,
    supersedesDiscountRuleId: string | null,
): DiscountGrantDraftInput {
    const iso = (day: string): string | null => (day ? new Date(day).toISOString() : null);
    return {
        templateUuid: form.templateUuid || null,
        priceTypeCode: form.priceTypeCode || null,
        ...benefitInput(form, 'draft'),
        title: form.title.trim() || null,
        validFrom: iso(form.validFrom),
        validTo: iso(form.validTo),
        justification: form.justification || null,
        supersedesDiscountRuleId,
        counterpartyIds: form.counterpartyIds,
        partnerId: form.partnerId || null,
        commitmentLevel: form.commitmentLevel || null,
        contractCommitmentId: form.contractCommitmentId || null,
        commitmentExceptionReason: form.commitmentExceptionReason.trim() || null,
        commitmentMissAction: form.commitmentMissAction || null,
        allowsBelowFloor: form.benefitType !== 'markup' && form.allowsBelowFloor,
    };
}
