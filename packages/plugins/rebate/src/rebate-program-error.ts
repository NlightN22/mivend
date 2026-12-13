export type RebateProgramErrorCode =
    | 'NOT_FOUND'
    | 'TEMPLATE_UNAVAILABLE'
    | 'NOT_EDITABLE'
    | 'STALE'
    | 'BAD_TRANSITION'
    | 'SCOPE_MISSING'
    | 'INVALID'
    | 'PARTNER_NOT_FOUND'
    | 'PROGRAM_NOT_ACTIVE'
    | 'OUT_OF_SCOPE'
    | 'SCOPE_UNKNOWN'
    | 'ALREADY_EXITED'
    | 'NOT_JOINED'
    | 'JOINING_MODE_NOT_ALLOWED'
    | 'ACTIVATION_NEEDS_APPROVAL'
    | 'PROGRAM_ENDED';

export class RebateProgramError extends Error {
    constructor(
        readonly code: RebateProgramErrorCode,
        readonly issues: string[] = [],
    ) {
        super(code);
    }
}

export const programLockKey = (programUuid: string): string => `rebate-program:${programUuid}`;
