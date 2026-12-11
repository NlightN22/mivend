import { I18nError } from '@vendure/core';

export const COMMITMENT_RESOLUTIONS = ['limits-zeroed', 'terminated', 'kept'] as const;
export type CommitmentResolution = (typeof COMMITMENT_RESOLUTIONS)[number];

export const MAX_DECISION_REASON = 2000;

// Stable codes; the manager translates them, the English text is the fallback.
export const COMMITMENT_DECISION_ERRORS = {
    notFound: ['COMMITMENT_DECISION_NOT_FOUND', 'Commitment not found'],
    notUnreachable: [
        'COMMITMENT_DECISION_NOT_UNREACHABLE',
        'The commitment is not judged unreachable, nothing to decide',
    ],
    alreadyDecided: [
        'COMMITMENT_DECISION_ALREADY_DECIDED',
        'A different decision is already recorded for this commitment',
    ],
    reasonRequired: [
        'COMMITMENT_DECISION_REASON_REQUIRED',
        'Keeping the commitment needs a reason',
    ],
    reasonTooLong: ['COMMITMENT_DECISION_REASON_TOO_LONG', 'The reason is too long'],
    unknownResolution: ['COMMITMENT_DECISION_UNKNOWN_RESOLUTION', 'Unknown resolution'],
} as const;

export type CommitmentDecisionRefusal = keyof typeof COMMITMENT_DECISION_ERRORS;

export class CommitmentDecisionError extends I18nError {
    constructor(reason: CommitmentDecisionRefusal) {
        const [code, message] = COMMITMENT_DECISION_ERRORS[reason];
        super(message, {}, code);
    }
}

export interface CheckedDecision {
    resolution: CommitmentResolution;
    reason: string | null;
}

export function checkDecision(
    resolution: string,
    reason: string | null | undefined,
): CheckedDecision {
    if (!(COMMITMENT_RESOLUTIONS as readonly string[]).includes(resolution)) {
        throw new CommitmentDecisionError('unknownResolution');
    }
    const text = reason?.trim() ? reason.trim() : null;
    if (text && text.length > MAX_DECISION_REASON)
        throw new CommitmentDecisionError('reasonTooLong');
    if (resolution === 'kept' && !text) throw new CommitmentDecisionError('reasonRequired');
    return { resolution: resolution as CommitmentResolution, reason: text };
}
