import { AdminApiError } from './client';

const KEYS: Record<string, string> = {
    TEMPLATE_UNKNOWN_KIND: 'printTemplates.errors.unknownKind',
    TEMPLATE_UNKNOWN_LANGUAGE: 'printTemplates.errors.unknownLanguage',
    TEMPLATE_NOT_RECEIVED: 'printTemplates.errors.notReceived',
    TEMPLATE_EMPTY: 'printTemplates.errors.empty',
    TEMPLATE_TOO_LARGE: 'printTemplates.errors.tooLarge',
    TEMPLATE_NOT_TEXT: 'printTemplates.errors.notText',
    TEMPLATE_NOT_HTML: 'printTemplates.errors.notHtml',
    TEMPLATE_FORBIDDEN_MARKUP: 'printTemplates.errors.forbiddenMarkup',
    TEMPLATE_MALFORMED_PLACEHOLDER: 'printTemplates.errors.malformedPlaceholder',
    TEMPLATE_UNKNOWN_PLACEHOLDER: 'printTemplates.errors.unknownPlaceholder',
    TEMPLATE_NOT_FOUND: 'printTemplates.errors.notFound',
    TEMPLATE_CHANGED: 'printTemplates.errors.changed',
    TEMPLATE_HASH_REQUIRED: 'printTemplates.errors.hashRequired',
    TEMPLATE_NOT_APPROVED: 'printTemplates.errors.notApproved',
    TEMPLATE_VALUE_MISSING: 'printTemplates.errors.valueMissing',
    CONTRACT_FORM_UNKNOWN_KIND: 'printTemplates.errors.contractFormUnknownKind',
    CONTRACT_FORM_CONTRACT_NOT_FOUND: 'printTemplates.errors.contractFormContractNotFound',
    CONTRACT_FORM_AMENDMENT_REQUIRED: 'printTemplates.errors.contractFormAmendmentRequired',
    CONTRACT_FORM_AMENDMENT_NOT_FOUND: 'printTemplates.errors.contractFormAmendmentNotFound',
    CONTRACT_FORM_NO_CHANGE: 'printTemplates.errors.contractFormNoChange',
    CONTRACT_FORM_NO_COMMITMENTS: 'printTemplates.errors.contractFormNoCommitments',
    CONTRACT_FORM_FILE_NOT_FOUND: 'printTemplates.errors.contractFormFileNotFound',
    CONTRACT_FORM_FILE_NOT_CONFIRMED: 'printTemplates.errors.contractFormFileNotConfirmed',
    CONTRACT_FORM_USE_SHEET_ACTION: 'printTemplates.errors.contractFormUseSheetAction',
    CONTRACT_FORM_ANNEX_NOT_FOUND: 'printTemplates.errors.contractFormAnnexNotFound',
    CONTRACT_FORM_ANNEX_SETTLED: 'printTemplates.errors.contractFormAnnexSettled',
    CONTRACT_FORM_ACT_PENDING: 'printTemplates.errors.contractFormActPending',
    CONTRACT_FORM_ACT_NOT_PENDING: 'printTemplates.errors.contractFormActNotPending',
    CONTRACT_FORM_ACT_ALREADY_SENT: 'printTemplates.errors.contractFormActAlreadySent',
    CONTRACT_FORM_NO_SHORTFALL: 'printTemplates.errors.contractFormNoShortfall',
    CONTRACT_FORM_ANNEX_TERMS_INVALID: 'printTemplates.errors.contractFormAnnexTermsInvalid',
    CONTRACT_FORM_OUTCOME_UNKNOWN: 'printTemplates.errors.contractFormOutcomeUnknown',
    CONTRACT_FORM_RETURNED_EQUIPMENT_REQUIRED:
        'printTemplates.errors.contractFormReturnedEquipmentRequired',
    CONTRACT_FORM_USE_ANNEX_ACTION: 'printTemplates.errors.contractFormUseOwnAction',
    CONTRACT_FORM_NO_EQUIPMENT: 'printTemplates.errors.contractFormNoEquipment',
    CONTRACT_FORM_EQUIPMENT_DESCRIPTION_REQUIRED:
        'printTemplates.errors.contractFormEquipmentDescriptionRequired',
    CONTRACT_FORM_EQUIPMENT_UNAVAILABLE: 'printTemplates.errors.contractFormEquipmentUnavailable',
    REBATE_ANNEX_SCOPE_UNKNOWN: 'printTemplates.errors.annexScopeUnknown',
    REBATE_REPORT_MONTH_INVALID: 'printTemplates.errors.reportMonthInvalid',
    REBATE_REPORT_NOT_ACTIVE: 'printTemplates.errors.reportNotActive',
    REBATE_REPORT_NO_ACCRUAL: 'printTemplates.errors.reportNoAccrual',
};

export const PRINT_TEMPLATE_ERROR_KEYS = Object.values(KEYS);

export type PrintTemplateErrorParams = { limitKb: number; names: string };

// An unknown code keeps the server's own text.
export function printTemplateErrorMessage(
    e: unknown,
    translate: (key: string, params: PrintTemplateErrorParams) => string,
    nameOf: (code: string) => string = code => code,
): string {
    const key = e instanceof AdminApiError && e.code ? KEYS[e.code] : undefined;
    if (!key) return e instanceof Error ? e.message : String(e);
    const ext = e instanceof AdminApiError ? e.extensions : undefined;
    const maxBytes = typeof ext?.maxBytes === 'number' ? ext.maxBytes : 0;
    const names = Array.isArray(ext?.names) ? ext.names.map(n => nameOf(String(n))).join(', ') : '';
    return translate(key, { limitKb: Math.round(maxBytes / 1024), names });
}

export function isTemplateMissingOrUnapproved(e: unknown): boolean {
    return (
        e instanceof AdminApiError &&
        (e.code === 'TEMPLATE_NOT_FOUND' || e.code === 'TEMPLATE_NOT_APPROVED')
    );
}
