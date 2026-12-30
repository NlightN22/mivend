import { datePeriodError } from '@mivend/ui-kit';
import { fundingSharesToInput } from './rebateFunding';
import { MAX_GOAL_LENGTH, parseBudgetMinor } from './marketingBudget';
import type { DocumentTemplate } from '../api/documentTemplates';
import { templateErrors, type TemplateKeys } from './documentTemplate';
import { ladderErrors, type LadderForm } from './ladderForm';
import { toMinorUnits } from '../components/special-terms/benefit';
import { bundleValid, giftValid, type BundleForm, type GiftForm } from './giftBundleForm';

export const MARKETING_TEMPLATE_KEYS: TemplateKeys = {
    discountPercent: 'percent',
    budget: 'budget',
    basis: 'justification',
};

export interface MarketingTemplateCheck {
    required: boolean;
    selected: DocumentTemplate | null;
}

export const MARKETING_FORM_FIELDS = [
    'templateUuid',
    'title',
    'partnerId',
    'counterpartyIds',
    'goal',
    'budget',
    'targetSales',
    'funding',
    'priceTypeCode',
    'facetCode',
    'facetValueCode',
    'percent',
    'ladder',
    'quantityMechanic',
    'period',
    'justification',
] as const;
export type MarketingFormField = (typeof MARKETING_FORM_FIELDS)[number];

export interface MarketingFormValues {
    templateUuid: string;
    title: string;
    goal: string;
    budget: string;
    targetSales: string;
    fundingOwn: string;
    fundingSupplier: string;
    priceTypeCode: string;
    priceTypeCodes: string[];
    facetCode: string;
    facetValueCode: string;
    percent: string;
    periodFrom: string;
    periodTo: string;
    justification: string;
    allCustomers: boolean;
    partnerId: string;
    counterpartyIds: string[];
    // 'ladder' replaces the percent with threshold steps.
    benefitType?: string;
    ladder?: LadderForm;
    gift?: GiftForm;
    bundle?: BundleForm;
    fixedPrice?: string;
    productIds?: string[];
}

// Values are `marketing.form.errors.*` keys, in field order of the page.
export type MarketingFormErrors = Partial<Record<MarketingFormField, string>>;

export function validateMarketingForm(
    v: MarketingFormValues,
    template: MarketingTemplateCheck = { required: false, selected: null },
): MarketingFormErrors {
    const errors: MarketingFormErrors = {};
    if (template.required && !template.selected) errors.templateUuid = 'templateChoice';
    if (!v.title.trim()) errors.title = 'title';
    if (!v.allCustomers && !v.partnerId) errors.partnerId = 'partnerRequired';
    else if (!v.allCustomers && v.counterpartyIds.length === 0) {
        errors.counterpartyIds = 'counterpartiesRequired';
    }
    if (v.goal.trim().length > MAX_GOAL_LENGTH) errors.goal = 'goalTooLong';
    if (parseBudgetMinor(v.budget) === 'invalid') errors.budget = 'budgetInvalid';
    if (parseBudgetMinor(v.targetSales) === 'invalid') errors.targetSales = 'targetSalesInvalid';
    if (!fundingSharesToInput(v)) errors.funding = 'fundingInvalid';
    if (!v.priceTypeCode) errors.priceTypeCode = 'priceType';
    const quantityKind = v.benefitType === 'gift' || v.benefitType === 'bundle';
    const fixed = v.benefitType === 'fixed-price';
    const byProducts = fixed && !!v.productIds?.length;
    if (!quantityKind && !byProducts && !v.facetCode) errors.facetCode = 'productGroup';
    if (!quantityKind && !byProducts && !v.facetValueCode) errors.facetValueCode = 'value';
    const isLadder = v.benefitType === 'ladder';
    const percent = Number(v.percent);
    if (fixed) {
        if (toMinorUnits(v.fixedPrice ?? '') === null)
            errors.quantityMechanic = 'fixedPriceInvalid';
    } else if (quantityKind) {
        const ok =
            v.benefitType === 'gift'
                ? !!v.gift && giftValid(v.gift)
                : !!v.bundle && bundleValid(v.bundle);
        if (!ok)
            errors.quantityMechanic = v.benefitType === 'gift' ? 'giftInvalid' : 'bundleInvalid';
    } else if (isLadder) {
        const rule = template.selected?.fieldRules.find(r => r.field === 'discountPercent');
        const range = { min: rule?.min ?? null, max: rule?.max ?? null };
        if (!v.ladder || Object.keys(ladderErrors(v.ladder, range)).length > 0) {
            errors.ladder = 'ladderInvalid';
        }
    } else if (!v.percent.trim()) errors.percent = 'percentRequired';
    else if (!(percent > 0 && percent <= 100)) errors.percent = 'percentInvalid';
    if (!v.periodFrom || !v.periodTo) errors.period = 'periodRequired';
    else if (datePeriodError(v.periodFrom, v.periodTo)) errors.period = 'periodInvalid';
    if (!v.justification.trim()) errors.justification = 'justification';
    const broken = templateErrors(
        template.selected,
        MARKETING_TEMPLATE_KEYS,
        { ...v },
        v.benefitType ?? 'additional-discount',
        'submit',
    );
    return { ...broken, ...errors };
}
