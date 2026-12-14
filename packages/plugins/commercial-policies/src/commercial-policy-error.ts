import { UserInputError } from '@vendure/core';

import type { PolicyIssue } from './policy-validate';

export type PolicyErrorCode =
    | 'INVALID'
    | 'NOT_FOUND'
    | 'STALE'
    | 'NO_DRAFT'
    | 'NOT_PUBLISHED'
    | 'PERIOD_OVER'
    | 'SCOPE_REFUSED';

export class CommercialPolicyError extends UserInputError {
    constructor(
        readonly reason: PolicyErrorCode,
        readonly issues: PolicyIssue[] = [],
    ) {
        const detail = issues.map(i => `${i.field}:${i.code}`).join(',');
        super(`COMMERCIAL_POLICY_${reason}${detail ? ` ${detail}` : ''}`);
    }
}
