import type { PlaceholderDefinition } from '../templates/template-kinds';

export const CONTRACT_FRAMEWORK_KIND = 'contract-framework';
export const CONTRACT_DEFERRED_PAYMENT_KIND = 'contract-deferred-payment';
export const CONTRACT_COMMITMENT_ANNEX_KIND = 'contract-commitment-annex';
export const CONTRACT_SUPPLEMENTARY_KIND = 'contract-supplementary-agreement';

export const CONTRACT_FORM_KIND_CODES = [
    CONTRACT_FRAMEWORK_KIND,
    CONTRACT_DEFERRED_PAYMENT_KIND,
    CONTRACT_COMMITMENT_ANNEX_KIND,
    CONTRACT_SUPPLEMENTARY_KIND,
] as const;
export type ContractFormKind = (typeof CONTRACT_FORM_KIND_CODES)[number];

const text = (
    code: string,
    label: string,
    source: PlaceholderDefinition['source'],
): PlaceholderDefinition => ({ code, label, source, kind: 'text' });

const optionalText = (
    code: string,
    label: string,
    source: PlaceholderDefinition['source'],
): PlaceholderDefinition => ({ ...text(code, label, source), optional: true });

const rows = (code: string, label: string): PlaceholderDefinition => ({
    code,
    label,
    source: 'contract',
    kind: 'rows',
});

const COMMON: readonly PlaceholderDefinition[] = [
    text('documentNumber', 'Document number', 'document'),
    text('issueDate', 'Date of the print', 'document'),
    text('organizationLegalName', 'Organization legal name', 'organization'),
    text('organizationTaxId', 'Organization tax id', 'organization'),
    text('organizationAddress', 'Organization legal address', 'organization'),
    optionalText(
        'organizationEdoId',
        'Organization electronic document exchange id',
        'organization',
    ),
    text('organizationKpp', 'Organization registration reason code', 'organization'),
    text('organizationEmail', 'Organization e-mail', 'organization'),
    text('organizationSignerName', 'Organization head, from the ERP', 'organization'),
    text('organizationSignerPosition', 'Position of the organization head', 'organization'),
    text('organizationSignerBasis', 'Basis of the head authority', 'organization'),
    text('organizationBankName', 'Organization bank name', 'organization'),
    text('organizationBankAccount', 'Organization bank account', 'organization'),
    text('organizationBankBik', 'Organization bank code', 'organization'),
    text('organizationCorrespondentAccount', 'Organization correspondent account', 'organization'),
    text('counterpartyName', 'Counterparty legal name', 'counterparty'),
    text('counterpartyTaxId', 'Counterparty tax id', 'counterparty'),
    text('counterpartyAddress', 'Counterparty legal address', 'counterparty'),
    optionalText(
        'counterpartyEdoId',
        'Counterparty electronic document exchange id',
        'counterparty',
    ),
    optionalText('counterpartyKpp', 'Counterparty registration reason code', 'counterparty'),
    text('counterpartyEmail', 'Counterparty e-mail', 'counterparty'),
    text('counterpartyBankName', 'Counterparty bank name', 'counterparty'),
    text('counterpartyBankAccount', 'Counterparty bank account', 'counterparty'),
    text('counterpartyBankBik', 'Counterparty bank code', 'counterparty'),
    text('counterpartyCorrespondentAccount', 'Counterparty correspondent account', 'counterparty'),
    text('contractNumber', 'Contract number', 'contract'),
    text('contractDate', 'Contract date', 'contract'),
    text('validFrom', 'Contract period start', 'contract'),
    text('validTo', 'Contract period end', 'contract'),
    text('currency', 'Contract currency', 'contract'),
    text('priceTypeName', 'Price type of the contract', 'contract'),
];

// The placeholders of each contract form; the print builds exactly these values (a test keeps both in step).
export const CONTRACT_FORM_PLACEHOLDERS: Record<
    ContractFormKind,
    readonly PlaceholderDefinition[]
> = {
    [CONTRACT_FRAMEWORK_KIND]: [
        ...COMMON,
        text('signerName', 'Signer of the counterparty', 'contract'),
        text('signerBasis', 'Basis of the signer authority', 'contract'),
        text('signedOn', 'Date the contract was signed', 'contract'),
        text('templateVersion', 'Version of the contract text', 'contract'),
        text('vatRatePercent', 'VAT rate, percent', 'contract'),
        text('deliveryTerms', 'Delivery terms', 'contract'),
        text('noticeEmail', 'E-mail for notices', 'contract'),
        text('renewalNoticeDays', 'Days of notice before an automatic renewal', 'contract'),
        text('autoRenewalRu', 'Automatic renewal, yes or no, in Russian', 'contract'),
        text('signingModeRu', 'Signing mode (paper or portal) in Russian', 'contract'),
        text('signingModeEn', 'Signing mode (paper or portal) in English', 'contract'),
        text('autoRenewalEn', 'Automatic renewal, yes or no, in English', 'contract'),
    ],
    [CONTRACT_DEFERRED_PAYMENT_KIND]: [
        ...COMMON,
        text('paymentDelayDays', 'Days of payment deferral', 'contract'),
    ],
    [CONTRACT_COMMITMENT_ANNEX_KIND]: [
        ...COMMON,
        rows(
            'commitmentRows',
            'Commitment rows: one tr with five td (number, measure, scope, target, period) per active commitment; place inside a table body',
        ),
    ],
    [CONTRACT_SUPPLEMENTARY_KIND]: [
        ...COMMON,
        text('amendmentNumber', 'Number of the contract change', 'contract'),
        text('effectiveFrom', 'Date the change takes effect', 'contract'),
        text('reason', 'Reason of the change', 'contract'),
        rows(
            'changeRows',
            'Change rows: one tr with three td (term, before, after) per changed term; place inside a table body',
        ),
    ],
};

export const CONTRACT_FORM_LABELS: Record<ContractFormKind, string> = {
    [CONTRACT_FRAMEWORK_KIND]: 'Framework supply contract',
    [CONTRACT_DEFERRED_PAYMENT_KIND]: 'Contract annex: deferred payment terms',
    [CONTRACT_COMMITMENT_ANNEX_KIND]: 'Contract annex: purchase commitments',
    [CONTRACT_SUPPLEMENTARY_KIND]: 'Supplementary agreement to the contract',
};

export function isContractFormKind(kind: string): kind is ContractFormKind {
    return (CONTRACT_FORM_KIND_CODES as readonly string[]).includes(kind);
}
