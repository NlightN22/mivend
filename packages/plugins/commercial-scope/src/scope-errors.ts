import { I18nError } from '@vendure/core';

// Stable codes; the manager translates them, the English text is the fallback.
export const SCOPE_ERRORS = {
    empty: [
        'SCOPE_EMPTY',
        'A scope needs at least one criterion; choose "all" to select everything',
    ],
    tooDeep: ['SCOPE_TOO_DEEP', 'Criteria groups are nested too deeply'],
    tooMany: ['SCOPE_TOO_MANY_CRITERIA', 'The scope has too many criteria'],
    unknownSlice: ['SCOPE_UNKNOWN_SLICE', 'Unknown slice for this subject'],
    operator: ['SCOPE_OPERATOR_NOT_ALLOWED', 'The operator is not allowed for this slice'],
    value: ['SCOPE_INVALID_VALUE', 'The criterion value is not valid'],
    slicePermission: ['SCOPE_SLICE_FORBIDDEN', 'You may not use this slice'],
    identityPermission: [
        'SCOPE_IDENTITY_FORBIDDEN',
        'You see counts only; single records are not shown to you',
    ],
    notFound: ['SCOPE_NOT_FOUND', 'Scope not found'],
    subjectNotFound: ['SCOPE_SUBJECT_NOT_FOUND', 'Subject not found'],
    versionConflict: ['SCOPE_VERSION_CONFLICT', 'The scope was changed by someone else'],
    frozen: ['SCOPE_FROZEN', 'The scope is frozen; unfreeze it to edit'],
    tooLargeToFreeze: [
        'SCOPE_TOO_LARGE_TO_FREEZE',
        'The scope matches too many subjects to freeze',
    ],
    ownerLocked: [
        'SCOPE_OWNER_LOCKED',
        'The rule is approved or under approval; its participant rules cannot change',
    ],
    ownerMismatch: ['SCOPE_OWNER_MISMATCH', 'The scope belongs to another rule or subject type'],
} as const;

export type ScopeRefusal = keyof typeof SCOPE_ERRORS;

export class ScopeError extends I18nError {
    constructor(reason: ScopeRefusal, detail?: string) {
        const [code, message] = SCOPE_ERRORS[reason];
        super(detail ? `${message}: ${detail}` : message, {}, code);
    }
}
