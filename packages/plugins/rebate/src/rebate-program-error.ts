export type RebateProgramErrorCode =
    | 'NOT_FOUND'
    | 'TEMPLATE_UNAVAILABLE'
    | 'ROLE_NOT_ALLOWED'
    | 'NOT_EDITABLE'
    | 'STALE'
    | 'BAD_TRANSITION'
    | 'SCOPE_MISSING'
    | 'INVALID'
    | 'PARTNER_NOT_FOUND'
    | 'PROGRAM_NOT_ACTIVE'
    | 'OUT_OF_SCOPE'
    | 'SCOPE_UNKNOWN'
    | 'REJOIN_TOO_EARLY'
    | 'NOT_JOINED'
    | 'JOINING_MODE_NOT_ALLOWED'
    | 'NO_ERP_ID'
    | 'APPROVAL_UNAVAILABLE'
    | 'OVERLAP'
    | 'PROGRAM_ENDED'
    | 'NOT_PUBLISHABLE'
    | 'RECIPIENT_NOT_OF_PARTNER'
    | 'RECIPIENT_LOCKED'
    | 'ACCEPTANCE_NOT_REQUIRED'
    | 'TERMS_VERSION_CHANGED'
    | 'FIRST_JOIN_BY_MANAGER'
    | 'REAPPLY_TOO_SOON';

export class RebateProgramError extends Error {
    constructor(
        readonly code: RebateProgramErrorCode,
        readonly issues: string[] = [],
    ) {
        super(code);
    }
}

export const programLockKey = (programUuid: string): string =>
    `rebate-program:${programUuid.toLowerCase()}`;
