import {
    REBATE_ACCRUAL_REPORT_KIND,
    REBATE_AGREEMENT_ANNEX_KIND,
    REBATE_AGREEMENT_SUPPLEMENT_KIND,
    SPECIAL_TERMS_COMMITMENT_FORM_KIND,
    SPECIAL_TERMS_FORM_CODES,
} from '@mivend/plugin-rebate';

import {
    CONTRACT_FORM_KIND_CODES,
    CONTRACT_FORM_LABELS,
    CONTRACT_FORM_PLACEHOLDERS,
} from '../contract-forms/contract-form-kinds';

export type PlaceholderKind = 'text' | 'rows';
export type PlaceholderSource =
    | 'partner'
    | 'organization'
    | 'agreement'
    | 'document'
    | 'accrual'
    | 'terms'
    | 'contract'
    | 'counterparty';

export interface PlaceholderDefinition {
    code: string;
    label: string;
    source: PlaceholderSource;
    kind: PlaceholderKind;
    // An empty optional value prints a dash instead of refusing the print.
    optional?: boolean;
}

export interface TemplateKindDefinition {
    kind: string;
    label: string;
    placeholders: readonly PlaceholderDefinition[];
}

const text = (code: string, label: string, source: PlaceholderSource): PlaceholderDefinition => ({
    code,
    label,
    source,
    kind: 'text',
});

const PARTY: readonly PlaceholderDefinition[] = [
    text('partnerName', 'Partner name', 'partner'),
    text('partnerTaxId', 'Partner tax id', 'partner'),
    text('organizationLegalName', 'Organization legal name', 'organization'),
    text('organizationTaxId', 'Organization tax id', 'organization'),
    text('organizationAddress', 'Organization legal address', 'organization'),
    text('organizationBankName', 'Organization bank name', 'organization'),
    text('organizationBankAccount', 'Organization bank account', 'organization'),
    text('organizationBankBik', 'Organization bank code', 'organization'),
    text('organizationCorrespondentAccount', 'Organization correspondent account', 'organization'),
];

const bilingual = (code: string, label: string): PlaceholderDefinition[] => [
    text(`${code}Ru`, `${label}, in Russian`, 'agreement'),
    text(`${code}En`, `${label}, in English`, 'agreement'),
];

const documentNumber = text('documentNumber', 'Document number', 'document');

const FORM_LABELS: Record<(typeof SPECIAL_TERMS_FORM_CODES)[number], [string, PlaceholderSource]> =
    {
        documentNumber: ['Document number (terms number and form number)', 'document'],
        issueDate: ['Date of the print', 'document'],
        organizationLegalName: ['Organization legal name', 'organization'],
        organizationTaxId: ['Organization tax id', 'organization'],
        organizationAddress: ['Organization legal address', 'organization'],
        partnerName: ['Partner name', 'partner'],
        partnerTaxId: ['Tax id of the first named counterparty', 'partner'],
        counterpartiesText: ['Named counterparties, separated by semicolons', 'terms'],
        termsTitle: ['Title of the terms', 'terms'],
        periodFrom: ['Period start', 'terms'],
        periodTo: ['Period end', 'terms'],
        goodsTextRu: ['Goods the terms cover, in Russian', 'terms'],
        goodsTextEn: ['Goods the terms cover, in English', 'terms'],
        benefitTextRu: ['The benefit, in Russian', 'terms'],
        benefitTextEn: ['The benefit, in English', 'terms'],
        contractNumber: ['Contract number', 'terms'],
        commitmentNumber: ['Commitment number', 'terms'],
        commitmentGoalTextRu: ['The commitment goal, in Russian', 'terms'],
        commitmentGoalTextEn: ['The commitment goal, in English', 'terms'],
        consequenceTextRu: ['What happens if the commitment is not met, in Russian', 'terms'],
        consequenceTextEn: ['What happens if the commitment is not met, in English', 'terms'],
    };

// Kinds are code because each carries behaviour (the values its print builds); the body of a template is data.
export const TEMPLATE_KINDS: readonly TemplateKindDefinition[] = [
    {
        kind: REBATE_AGREEMENT_SUPPLEMENT_KIND,
        label: 'Rebate agreement supplement',
        placeholders: [
            ...PARTY,
            text('agreementNumber', 'Agreement number', 'agreement'),
            text('agreementDate', 'Agreement date (the day it was drafted)', 'agreement'),
            text('periodFrom', 'Period start', 'agreement'),
            text('periodTo', 'Period end', 'agreement'),
            text('settlementInterval', 'Settlement interval code', 'agreement'),
            text('settlementIntervalRu', 'Settlement interval as words, in Russian', 'agreement'),
            text('settlementIntervalEn', 'Settlement interval as words, in English', 'agreement'),
            text('currency', 'Currency', 'agreement'),
            text('scaleMethodTextRu', 'How the scale applies, in Russian', 'agreement'),
            text('scaleMethodTextEn', 'How the scale applies, in English', 'agreement'),
            {
                code: 'rateScaleRows',
                label: 'Rate scale rows: one tr with two td (threshold, percent) per step; place inside a table body',
                source: 'agreement',
                kind: 'rows',
            },
        ],
    },
    {
        kind: REBATE_AGREEMENT_ANNEX_KIND,
        label: 'Rebate agreement annex 1: accrual parameters',
        placeholders: [
            documentNumber,
            ...PARTY,
            text('agreementNumber', 'Agreement number', 'agreement'),
            text('agreementVersion', 'Agreement version', 'agreement'),
            text('agreementDate', 'Agreement date (the day it was drafted)', 'agreement'),
            text('periodFrom', 'Period start', 'agreement'),
            text('periodTo', 'Period end', 'agreement'),
            text('currency', 'Currency', 'agreement'),
            ...bilingual('accrualRuleText', 'Accrual rule'),
            ...bilingual('scaleMethodText', 'How the scale applies'),
            ...bilingual('goodsText', 'Goods the rebate counts'),
            ...bilingual('counterpartiesText', 'Counterparties whose sales count'),
            ...bilingual('payoutLimitText', 'Payout limit'),
            {
                code: 'rateScaleRows',
                label: 'Rate scale rows: one tr with two td (threshold, percent) per step; place inside a table body',
                source: 'agreement',
                kind: 'rows',
            },
        ],
    },
    {
        kind: REBATE_ACCRUAL_REPORT_KIND,
        label: 'Rebate monthly accrual report',
        placeholders: [
            documentNumber,
            ...PARTY,
            text('agreementNumber', 'Agreement number', 'agreement'),
            text('periodFrom', 'Period start', 'agreement'),
            text('periodTo', 'Period end', 'agreement'),
            text('currency', 'Currency', 'agreement'),
            text('reportMonth', 'Reported month (YYYY-MM)', 'accrual'),
            text('dataDate', 'Date of the sales data', 'accrual'),
            text('accruedInMonth', 'Accrued in the month', 'accrual'),
            text('accruedToDate', 'Accrued from the start to the end of the month', 'accrual'),
            {
                code: 'accrualRows',
                label: 'Accrual rows: one tr with five td (dates, sales counted, kilograms, percent, accrued) per booking; place inside a table body',
                source: 'accrual',
                kind: 'rows',
            },
        ],
    },
    {
        kind: SPECIAL_TERMS_COMMITMENT_FORM_KIND,
        label: 'Special terms: commitments form to be signed',
        placeholders: SPECIAL_TERMS_FORM_CODES.map(code =>
            text(code, FORM_LABELS[code][0], FORM_LABELS[code][1]),
        ),
    },
    ...CONTRACT_FORM_KIND_CODES.map(kind => ({
        kind,
        label: CONTRACT_FORM_LABELS[kind],
        placeholders: CONTRACT_FORM_PLACEHOLDERS[kind],
    })),
];

export function findTemplateKind(kind: string): TemplateKindDefinition | undefined {
    return TEMPLATE_KINDS.find(k => k.kind === kind);
}
