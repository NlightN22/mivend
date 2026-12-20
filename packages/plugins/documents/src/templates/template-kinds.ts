import { REBATE_AGREEMENT_SUPPLEMENT_KIND } from '@mivend/plugin-rebate';

export type PlaceholderKind = 'text' | 'rows';
export type PlaceholderSource = 'partner' | 'organization' | 'agreement';

export interface PlaceholderDefinition {
    code: string;
    label: string;
    source: PlaceholderSource;
    kind: PlaceholderKind;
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

// Kinds are code because each carries behaviour (the values its print builds); the body of a template is data.
export const TEMPLATE_KINDS: readonly TemplateKindDefinition[] = [
    {
        kind: REBATE_AGREEMENT_SUPPLEMENT_KIND,
        label: 'Rebate agreement supplement',
        placeholders: [
            text('partnerName', 'Partner name', 'partner'),
            text('partnerTaxId', 'Partner tax id', 'partner'),
            text('organizationLegalName', 'Organization legal name', 'organization'),
            text('organizationTaxId', 'Organization tax id', 'organization'),
            text('organizationAddress', 'Organization legal address', 'organization'),
            text('organizationBankName', 'Organization bank name', 'organization'),
            text('organizationBankAccount', 'Organization bank account', 'organization'),
            text('organizationBankBik', 'Organization bank code', 'organization'),
            text(
                'organizationCorrespondentAccount',
                'Organization correspondent account',
                'organization',
            ),
            text('agreementNumber', 'Agreement number', 'agreement'),
            text('agreementDate', 'Agreement date (the day it was drafted)', 'agreement'),
            text('periodFrom', 'Period start', 'agreement'),
            text('periodTo', 'Period end', 'agreement'),
            text('settlementInterval', 'Settlement interval', 'agreement'),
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
];

export function findTemplateKind(kind: string): TemplateKindDefinition | undefined {
    return TEMPLATE_KINDS.find(k => k.kind === kind);
}
