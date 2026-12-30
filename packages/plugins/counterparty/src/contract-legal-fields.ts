import { UserInputError } from '@vendure/core';

import { assertValidDate } from './contract-edit-validation';

// Facts the printed contract needs; portal-owned, the ERP stream never writes them.
export const LEGAL_TEXT_FIELDS = [
    'signerName',
    'signerBasis',
    'templateVersion',
    'terminationReason',
    'deliveryTerms',
    'noticeEmail',
    'noticeEdoId',
] as const;
export const LEGAL_DATE_FIELDS = ['signedOn', 'terminatedOn'] as const;
export const LEGAL_FIELDS = [
    ...LEGAL_TEXT_FIELDS,
    ...LEGAL_DATE_FIELDS,
    'signingChannel',
    'vatRatePercent',
] as const;
export type LegalField = (typeof LEGAL_FIELDS)[number];

export const SIGNING_CHANNELS = ['paper', 'portal'] as const;

export type ContractLegalInput = {
    [K in LegalField]?: string | null;
};

const MAX_TEXT = 2000;
const MAX_SHORT = 200;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LONG = new Set<string>(['signerBasis', 'terminationReason', 'deliveryTerms']);

// A blank value clears the field; undefined leaves it as it is.
export function normalizeLegal(input: ContractLegalInput): ContractLegalInput {
    const out: ContractLegalInput = {};
    for (const key of LEGAL_FIELDS) {
        const value = input[key];
        if (value === undefined) continue;
        const text = value === null ? '' : String(value).trim();
        out[key] = text === '' ? null : text;
        if (key === 'vatRatePercent' && out[key] && /^\d{1,3}(\.\d{1,2})?$/.test(text))
            out[key] = Number(text).toFixed(2);
    }
    return out;
}

export function assertValidLegal(values: ContractLegalInput): void {
    for (const key of LEGAL_TEXT_FIELDS) {
        const value = values[key];
        if (value != null && value.length > (LONG.has(key) ? MAX_TEXT : MAX_SHORT)) {
            throw new UserInputError(`The contract field ${key} is too long`);
        }
    }
    for (const key of LEGAL_DATE_FIELDS) {
        const value = values[key];
        if (value != null) assertValidDate(value);
    }
    if (
        values.signingChannel != null &&
        !(SIGNING_CHANNELS as readonly string[]).includes(values.signingChannel)
    ) {
        throw new UserInputError(`Unknown signing channel: ${values.signingChannel}`);
    }
    if (values.noticeEmail != null && !EMAIL.test(values.noticeEmail)) {
        throw new UserInputError('The notice e-mail is not a valid address');
    }
    const vat = values.vatRatePercent;
    if (vat != null && !(/^\d{1,3}(\.\d{1,2})?$/.test(vat) && Number(vat) <= 100)) {
        throw new UserInputError('The VAT rate is a percent from 0 to 100 with up to two decimals');
    }
}
