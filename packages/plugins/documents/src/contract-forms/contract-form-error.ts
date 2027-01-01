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
