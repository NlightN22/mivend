import { GraphQLError } from 'graphql';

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
    fileNotFound: ['CONTRACT_FILE_NOT_FOUND', 'Contract file not found'],
} as const;

export type ContractFileRefusal = keyof typeof CONTRACT_FILE_ERRORS;

export class ContractFileRefusalError extends GraphQLError {
    constructor(reason: ContractFileRefusal, detail?: string) {
        const [code, message] = CONTRACT_FILE_ERRORS[reason];
        super(detail ? `${message}: ${detail}` : message, { extensions: { code } });
    }
}
