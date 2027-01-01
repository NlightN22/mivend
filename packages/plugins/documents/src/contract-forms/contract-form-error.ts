import { I18nError } from '@vendure/core';

// Stable codes; the manager translates them, the English text is the fallback.
export const CONTRACT_FORM_ERRORS = {
    unknownKind: ['CONTRACT_FORM_UNKNOWN_KIND', 'Unknown contract form'],
    contractNotFound: ['CONTRACT_FORM_CONTRACT_NOT_FOUND', 'Contract not found'],
    amendmentRequired: [
        'CONTRACT_FORM_AMENDMENT_REQUIRED',
        'A supplementary agreement needs the contract change',
    ],
    amendmentNotFound: ['CONTRACT_FORM_AMENDMENT_NOT_FOUND', 'Contract change not found'],
    noChange: ['CONTRACT_FORM_NO_CHANGE', 'The contract change changed no term'],
    noCommitments: ['CONTRACT_FORM_NO_COMMITMENTS', 'The contract has no active commitments'],
    fileNotFound: ['CONTRACT_FORM_FILE_NOT_FOUND', 'Contract file not found'],
    fileNotConfirmed: [
        'CONTRACT_FORM_FILE_NOT_CONFIRMED',
        'The signature of the file is not confirmed yet',
    ],
    noEquipment: [
        'CONTRACT_FORM_NO_EQUIPMENT',
        'The contract has no equipment value, share and brand',
    ],
    equipmentDescriptionRequired: [
        'CONTRACT_FORM_EQUIPMENT_DESCRIPTION_REQUIRED',
        'The equipment description is required, up to 4000 characters',
    ],
    equipmentUnavailable: [
        'CONTRACT_FORM_EQUIPMENT_UNAVAILABLE',
        'The equipment turnover could not be read, try again later',
    ],
    useAnnexAction: ['CONTRACT_FORM_USE_ANNEX_ACTION', 'This form is issued with its own action'],
    annexNotFound: ['CONTRACT_FORM_ANNEX_NOT_FOUND', 'Equipment annex not found'],
    annexSettled: ['CONTRACT_FORM_ANNEX_SETTLED', 'The equipment annex is already settled'],
    actPending: [
        'CONTRACT_FORM_ACT_PENDING',
        'A settlement act of this annex is waiting for approval',
    ],
    actNotPending: [
        'CONTRACT_FORM_ACT_NOT_PENDING',
        'The settlement act is not waiting for approval',
    ],
    actAlreadySent: [
        'CONTRACT_FORM_ACT_ALREADY_SENT',
        'The settlement act was already sent to the approvals service and cannot be withdrawn here',
    ],
    noShortfall: [
        'CONTRACT_FORM_NO_SHORTFALL',
        'The equipment annex has no unrepaid part after its term',
    ],
    annexTermsInvalid: [
        'CONTRACT_FORM_ANNEX_TERMS_INVALID',
        'The annex needs a brand, a share from 0 to 100 and a term with the start not after the end',
    ],
    outcomeUnknown: ['CONTRACT_FORM_OUTCOME_UNKNOWN', 'Unknown settlement outcome'],
    returnedEquipmentRequired: [
        'CONTRACT_FORM_RETURNED_EQUIPMENT_REQUIRED',
        'List the returned equipment, up to 4000 characters',
    ],
    useSheetAction: [
        'CONTRACT_FORM_USE_SHEET_ACTION',
        'The registration sheet is issued for a confirmed file',
    ],
} as const;

export type ContractFormRefusal = keyof typeof CONTRACT_FORM_ERRORS;

export class ContractFormError extends I18nError {
    constructor(reason: ContractFormRefusal) {
        const [code, message] = CONTRACT_FORM_ERRORS[reason];
        super(message, {}, code);
    }
}
