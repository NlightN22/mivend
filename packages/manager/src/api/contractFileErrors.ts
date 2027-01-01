import { AdminApiError } from './client';

const BYTES_IN_MB = 1024 * 1024;

const ERROR_KEYS: Record<string, string> = {
    CONTRACT_FILE_UNKNOWN_KIND: 'customers.contracts.errors.unknownKind',
    CONTRACT_FILE_AMENDMENT_KIND_MISMATCH: 'customers.contracts.errors.amendmentKindMismatch',
    CONTRACT_FILE_NOT_RECEIVED: 'customers.contracts.errors.notReceived',
    CONTRACT_FILE_TOO_LARGE: 'customers.contracts.errors.tooLarge',
    CONTRACT_FILE_EMPTY: 'customers.contracts.errors.empty',
    CONTRACT_FILE_TYPE_NOT_ALLOWED: 'customers.contracts.errors.typeNotAllowed',
    CONTRACT_FILE_CONTRACT_NOT_FOUND: 'customers.contracts.errors.contractNotFound',
    CONTRACT_FILE_AMENDMENT_NOT_FOUND: 'customers.contracts.errors.amendmentNotFound',
    CONTRACT_FILE_NOT_FOUND: 'customers.contracts.errors.fileNotFound',
    CONTRACT_FILE_NOT_CONFIRMABLE: 'customers.contracts.errors.notConfirmable',
    CONTRACT_FILE_ALREADY_CONFIRMED: 'customers.contracts.errors.alreadyConfirmed',
    CONTRACT_FILE_NOT_CONFIRMED: 'customers.contracts.errors.notConfirmed',
    CONTRACT_FILE_INVALID_ORIGIN: 'customers.contracts.errors.invalidOrigin',
    CONTRACT_FILE_INVALID_SIGNED_ON: 'customers.contracts.errors.invalidSignedOn',
    CONTRACT_FILE_MISMATCH_NEEDS_ACKNOWLEDGEMENT:
        'customers.contracts.errors.mismatchNeedsAcknowledgement',
};

const TOO_LARGE_NO_LIMIT_KEY = 'customers.contracts.errors.tooLargeNoLimit';

export const CONTRACT_FILE_ERROR_KEYS = [...Object.values(ERROR_KEYS), TOO_LARGE_NO_LIMIT_KEY];

// An unknown code keeps the server's own text.
export function contractFileErrorMessage(
    e: unknown,
    translate: (key: string, params: { limitMb: number }) => string,
): string {
    const key = e instanceof AdminApiError && e.code ? ERROR_KEYS[e.code] : undefined;
    const maxBytes = e instanceof AdminApiError ? e.extensions?.maxBytes : undefined;
    const limitMb = typeof maxBytes === 'number' ? Math.round(maxBytes / BYTES_IN_MB) : 0;
    if (key === ERROR_KEYS.CONTRACT_FILE_TOO_LARGE && limitMb < 1)
        return translate(TOO_LARGE_NO_LIMIT_KEY, { limitMb });
    if (key) return translate(key, { limitMb });
    return e instanceof Error ? e.message : String(e);
}
