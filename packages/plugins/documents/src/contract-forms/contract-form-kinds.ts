import type { PlaceholderDefinition } from '../templates/template-kinds';

export const CONTRACT_FRAMEWORK_KIND = 'contract-framework';
export const CONTRACT_DEFERRED_PAYMENT_KIND = 'contract-deferred-payment';
export const CONTRACT_COMMITMENT_ANNEX_KIND = 'contract-commitment-annex';
export const CONTRACT_SUPPLEMENTARY_KIND = 'contract-supplementary-agreement';
export const CONTRACT_REGISTRATION_SHEET_KIND = 'contract-registration-sheet';
export const CONTRACT_EQUIPMENT_ANNEX_KIND = 'contract-equipment-annex';
export const CONTRACT_EQUIPMENT_SETTLEMENT_KIND = 'contract-equipment-settlement-act';

export const CONTRACT_FORM_KIND_CODES = [
    CONTRACT_FRAMEWORK_KIND,
    CONTRACT_DEFERRED_PAYMENT_KIND,
    CONTRACT_COMMITMENT_ANNEX_KIND,
    CONTRACT_SUPPLEMENTARY_KIND,
    CONTRACT_REGISTRATION_SHEET_KIND,
    CONTRACT_EQUIPMENT_ANNEX_KIND,
    CONTRACT_EQUIPMENT_SETTLEMENT_KIND,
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
    text('signerName', 'Signer of the counterparty', 'contract'),
    text('signerBasis', 'Basis of the signer authority', 'contract'),
];

// The sheet names the parties and the contract only; bank and signer details stay out so a missing one never blocks it.
const SHEET_COMMON: readonly string[] = [
    'documentNumber',
    'issueDate',
    'organizationLegalName',
    'organizationTaxId',
    'counterpartyName',
    'counterpartyTaxId',
    'contractNumber',
    'contractDate',
];

// Only the number, the date and the contract number must exist; a missing party or contract detail prints a dash, never blocks the record.
const SHEET_REQUIRED: readonly string[] = ['documentNumber', 'issueDate', 'contractNumber'];

const ANNEX_COMMON: readonly string[] = [
    'documentNumber',
    'issueDate',
    'organizationLegalName',
    'counterpartyName',
    'contractNumber',
    'contractDate',
    'currency',
    'organizationSignerName',
    'signerName',
];

// Signer names may be missing in the master data; the signature line then prints a dash.
const ANNEX_OPTIONAL: readonly string[] = ['organizationSignerName', 'signerName'];

// The placeholders of each contract form; the print builds exactly these values (a test keeps both in step).
export const CONTRACT_FORM_PLACEHOLDERS: Record<
    ContractFormKind,
    readonly PlaceholderDefinition[]
> = {
    [CONTRACT_FRAMEWORK_KIND]: [
        ...COMMON,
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
    [CONTRACT_REGISTRATION_SHEET_KIND]: [
        ...COMMON.filter(p => SHEET_COMMON.includes(p.code)).map(p => ({
            ...p,
            optional: !SHEET_REQUIRED.includes(p.code),
        })),
        text('fileName', 'Name of the registered file', 'contract'),
        text('fileSha256', 'SHA-256 fingerprint of the registered file', 'contract'),
        text('fileOrigin', 'Form the file was signed on (own form or client form)', 'contract'),
        text('fileSignedOn', 'Signing date confirmed by the staff member', 'contract'),
        text('fileConfirmedBy', 'Staff member who confirmed the signature', 'contract'),
        text('fileConfirmedOn', 'Date of the confirmation', 'contract'),
    ],
    [CONTRACT_EQUIPMENT_ANNEX_KIND]: [
        ...COMMON.filter(p => ANNEX_COMMON.includes(p.code)).map(p => ({
            ...p,
            optional: ANNEX_OPTIONAL.includes(p.code),
        })),
        text(
            'equipmentDescription',
            'Description of the equipment, typed when issuing',
            'contract',
        ),
        text('equipmentValue', 'Value of the equipment', 'contract'),
        text('brandName', 'Brand whose turnover repays the equipment', 'contract'),
        text('writeOffPercent', 'Share of the brand turnover written off, percent', 'contract'),
        text('termStart', 'Repayment term start', 'contract'),
        text('termEnd', 'Repayment term end', 'contract'),
        text('shortfall', 'Unrepaid part of the value at the print date', 'contract'),
    ],
    [CONTRACT_EQUIPMENT_SETTLEMENT_KIND]: [
        ...COMMON.filter(p => ANNEX_COMMON.includes(p.code)).map(p => ({
            ...p,
            optional: ANNEX_OPTIONAL.includes(p.code),
        })),
        text('annexNumber', 'Number of the settled annex', 'contract'),
        text('annexDate', 'Date of the settled annex', 'contract'),
        text('termEnd', 'End of the repayment term of the annex', 'contract'),
        text('equipmentValue', 'Value of the equipment', 'contract'),
        text('repaid', 'Part of the value repaid by the end of the term', 'contract'),
        text('shortfall', 'Unrepaid part of the value at the end of the term', 'contract'),
        text('outcomeText', 'The settlement the parties chose, as a sentence', 'contract'),
    ],
};

export const CONTRACT_FORM_LABELS: Record<ContractFormKind, string> = {
    [CONTRACT_FRAMEWORK_KIND]: 'Framework supply contract',
    [CONTRACT_DEFERRED_PAYMENT_KIND]: 'Contract annex: deferred payment terms',
    [CONTRACT_COMMITMENT_ANNEX_KIND]: 'Contract annex: purchase commitments',
    [CONTRACT_SUPPLEMENTARY_KIND]: 'Supplementary agreement to the contract',
    [CONTRACT_REGISTRATION_SHEET_KIND]: 'Registration sheet of a signed contract file',
    [CONTRACT_EQUIPMENT_ANNEX_KIND]: 'Contract annex: equipment repaid by brand turnover',
    [CONTRACT_EQUIPMENT_SETTLEMENT_KIND]: 'Equipment settlement act',
};

export function isContractFormKind(kind: string): kind is ContractFormKind {
    return (CONTRACT_FORM_KIND_CODES as readonly string[]).includes(kind);
}
