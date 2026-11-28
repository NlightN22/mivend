import { describe, expect, it } from 'vitest';

import {
    MAX_REASON_LENGTH,
    decideResult,
    lastDecisionComment,
    orderReasonFor,
    outcomeMachineEvent,
} from '../../result-decision';
import type { DecisionInput } from '../../result-decision';

const base: DecisionInput = {
    entityId: 'o1',
    orderUuid: 'o1',
    entityVersion: 2,
    requestVersion: 2,
    currentVersion: 2,
    requestStatus: 'accepted',
};

describe('decideResult', () => {
    it('applies a result for the current version, whatever the in-flight status', () => {
        for (const requestStatus of ['queued', 'sent', 'accepted', 'failed'] as const) {
            expect(decideResult({ ...base, requestStatus }).kind).toBe('apply');
        }
    });

    it('marks a result stale when the version is below the current one', () => {
        const d = decideResult({ ...base, entityVersion: 1, requestVersion: 1 });
        expect(d.kind).toBe('stale');
    });

    it('marks a result stale when its version differs from the found request', () => {
        expect(decideResult({ ...base, entityVersion: 3 }).kind).toBe('stale');
        expect(decideResult({ ...base, entityVersion: 1 }).kind).toBe('stale');
    });

    it('refuses a completed or not-required request and another document', () => {
        expect(decideResult({ ...base, requestStatus: 'completed' }).kind).toBe('refuse');
        expect(decideResult({ ...base, requestStatus: 'not-required' }).kind).toBe('refuse');
        expect(decideResult({ ...base, entityId: 'other' }).kind).toBe('refuse');
    });
});

describe('reasons and mapping', () => {
    it('takes the comment of the last decision and truncates it', () => {
        const long = 'x'.repeat(MAX_REASON_LENGTH + 50);
        const decisions = [
            {
                step: 'a',
                userId: 'u',
                action: 'approve' as const,
                comment: 'first',
                decidedAt: 't',
            },
            {
                step: 'b',
                userId: 'u',
                action: 'reject' as const,
                comment: ` ${long} `,
                decidedAt: 't',
            },
        ];
        expect(lastDecisionComment(decisions)).toHaveLength(MAX_REASON_LENGTH);
        expect(lastDecisionComment(decisions.slice(0, 1))).toBe('first');
        expect(lastDecisionComment([])).toBeNull();
        expect(lastDecisionComment([{ ...decisions[0], comment: '  ' }])).toBeNull();
    });

    it('maps a non-approved outcome to a stable code and an approval to no reason', () => {
        expect(orderReasonFor('rejected')).toBe('APPROVAL_REJECTED');
        expect(orderReasonFor('returned')).toBe('APPROVAL_RETURNED');
        expect(orderReasonFor('cancelled')).toBe('APPROVAL_CANCELLED');
        expect(orderReasonFor('approved')).toBeNull();
    });

    it('maps every outcome to the machine event of the same name', () => {
        expect(outcomeMachineEvent('approved')).toBe('approved');
        expect(outcomeMachineEvent('returned')).toBe('returned');
        expect(outcomeMachineEvent('cancelled')).toBe('cancelled');
        expect(outcomeMachineEvent('rejected')).toBe('rejected');
    });
});
