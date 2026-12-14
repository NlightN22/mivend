import { datePeriodError } from '@mivend/ui-kit';
import { MAX_GOAL_LENGTH, parseBudgetMinor } from './marketingBudget';

export const MARKETING_FORM_FIELDS = [
    'title',
    'partnerId',
    'counterpartyIds',
    'goal',
    'budget',
    'priceTypeCode',
    'facetCode',
    'facetValueCode',
    'percent',
    'period',
    'justification',
] as const;
export type MarketingFormField = (typeof MARKETING_FORM_FIELDS)[number];

export interface MarketingFormValues {
    title: string;
    goal: string;
    budget: string;
    priceTypeCode: string;
    facetCode: string;
    facetValueCode: string;
    percent: string;
    periodFrom: string;
    periodTo: string;
    justification: string;
    allCustomers: boolean;
    partnerId: string;
    counterpartyIds: string[];
}

// Values are `marketing.form.errors.*` keys, in field order of the page.
export type MarketingFormErrors = Partial<Record<MarketingFormField, string>>;

export function validateMarketingForm(v: MarketingFormValues): MarketingFormErrors {
    const errors: MarketingFormErrors = {};
    if (!v.title.trim()) errors.title = 'title';
    if (!v.allCustomers && !v.partnerId) errors.partnerId = 'partnerRequired';
    else if (!v.allCustomers && v.counterpartyIds.length === 0) {
        errors.counterpartyIds = 'counterpartiesRequired';
    }
    if (v.goal.trim().length > MAX_GOAL_LENGTH) errors.goal = 'goalTooLong';
    if (parseBudgetMinor(v.budget) === 'invalid') errors.budget = 'budgetInvalid';
    if (!v.priceTypeCode) errors.priceTypeCode = 'priceType';
    if (!v.facetCode) errors.facetCode = 'productGroup';
    if (!v.facetValueCode) errors.facetValueCode = 'value';
    const percent = Number(v.percent);
    if (!v.percent.trim()) errors.percent = 'percentRequired';
    else if (!(percent > 0 && percent <= 100)) errors.percent = 'percentInvalid';
    if (!v.periodFrom || !v.periodTo) errors.period = 'periodRequired';
    else if (datePeriodError(v.periodFrom, v.periodTo)) errors.period = 'periodInvalid';
    if (!v.justification.trim()) errors.justification = 'justification';
    return errors;
}
