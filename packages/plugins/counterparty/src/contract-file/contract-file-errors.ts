import { I18nError } from '@vendure/core';

import { MAX_CONTRACT_FILE_BYTES } from './contract-file.constants';

// Stable codes of the upload refusals; the manager translates them, the English text is the fallback.
export const CONTRACT_FILE_ERRORS = {
    unknownKind: ['CONTRACT_FILE_UNKNOWN_KIND', 'Unknown contract file kind'],
    amendmentKindMismatch: [
        'CONTRACT_FILE_AMENDMENT_KIND_MISMATCH',
        'An amendment file needs the amendment kind and an amendment',
    ],
    notReceived: ['CONTRACT_FILE_NOT_RECEIVED', 'No file received'],
    tooLarge: ['CONTRACT_FILE_TOO_LARGE', 'The file is too large'],
    empty: ['CONTRACT_FILE_EMPTY', 'The file is empty'],
    typeNotAllowed: ['CONTRACT_FILE_TYPE_NOT_ALLOWED', 'Only PDF, PNG and JPEG files are accepted'],
    contractNotFound: ['CONTRACT_FILE_CONTRACT_NOT_FOUND', 'Contract not found'],
    amendmentNotFound: [
        'CONTRACT_FILE_AMENDMENT_NOT_FOUND',
        'Amendment not found on this contract',
    ],
    subjectKindMismatch: [
        'CONTRACT_FILE_SUBJECT_KIND_MISMATCH',
        'This file kind needs the object it was signed for, and other kinds take none',
    ],
    subjectNotAttachable: [
        'CONTRACT_FILE_SUBJECT_NOT_ATTACHABLE',
        'The document cannot be attached to this contract for that object',
    ],
    fileNotFound: ['CONTRACT_FILE_NOT_FOUND', 'Contract file not found'],
    mismatchNeedsAcknowledgement: [
        'CONTRACT_FILE_MISMATCH_NEEDS_ACKNOWLEDGEMENT',
        'The scan names another document; confirm only after checking it yourself',
    ],
    notConfirmable: [
        'CONTRACT_FILE_NOT_CONFIRMABLE',
        'Only a stored scan or amendment file with a fingerprint can be confirmed',
    ],
    alreadyConfirmed: [
        'CONTRACT_FILE_ALREADY_CONFIRMED',
        'The file is already confirmed; use the correction',
    ],
    notConfirmed: ['CONTRACT_FILE_NOT_CONFIRMED', 'The file is not confirmed yet'],
    invalidOrigin: ['CONTRACT_FILE_INVALID_ORIGIN', 'Unknown origin of the signed form'],
    invalidSignedOn: [
        'CONTRACT_FILE_INVALID_SIGNED_ON',
        'The signing date must be a valid date that is not in the future',
    ],
} as const;

export type ContractFileRefusal = keyof typeof CONTRACT_FILE_ERRORS;

// I18nError keeps an ordinary staff refusal at warn level in the server log instead of an error with a stack.
export class ContractFileRefusalError extends I18nError {
    constructor(reason: ContractFileRefusal, detail?: string) {
        const [code, message] = CONTRACT_FILE_ERRORS[reason];
        super(detail ? `${message}: ${detail}` : message, {}, code);
        if (reason === 'tooLarge') this.extensions.maxBytes = MAX_CONTRACT_FILE_BYTES;
    }
}
