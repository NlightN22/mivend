import { I18nError } from '@vendure/core';

// Stable codes; the manager translates them.
export const DOCUMENT_ERRORS = {
    scopeUnknown: [
        'REBATE_ANNEX_SCOPE_UNKNOWN',
        'The goods or counterparties of the agreement cannot be listed exactly',
    ],
    reportMonth: [
        'REBATE_REPORT_MONTH_INVALID',
        'The month is not an ended month of the agreement period',
    ],
    reportStatus: ['REBATE_REPORT_NOT_ACTIVE', 'The agreement has not been active'],
    reportEmpty: ['REBATE_REPORT_NO_ACCRUAL', 'No accrual is booked for this month'],
} as const;

export type DocumentRefusal = keyof typeof DOCUMENT_ERRORS;

export class RebateDocumentError extends I18nError {
    constructor(reason: DocumentRefusal) {
        const [code, message] = DOCUMENT_ERRORS[reason];
        super(message, {}, code);
    }
}
