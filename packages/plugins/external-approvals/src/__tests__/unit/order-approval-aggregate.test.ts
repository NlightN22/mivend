import { describe, expect, it } from 'vitest';

import { computeOrderApproval } from '../../order-approval-aggregate';
import type { KindRequestSnapshot } from '../../order-approval-aggregate';

const CREDIT = 'credit.limit-exceeded';
const FLOOR = 'price.below-floor';

const snap = (
    approvalType: string,
    status: KindRequestSnapshot['status'],
    outcome: string | null = null,
    over: Partial<KindRequestSnapshot> = {},
): KindRequestSnapshot => ({
    approvalType,
    version: 1,
    status,
    outcome,
    outcomeReason: null,
    httpStatus: null,
    lastError: null,
    ...over,
});

const open = (t: string): KindRequestSnapshot => snap(t, 'accepted');
const approved = (t: string): KindRequestSnapshot => snap(t, 'completed', 'approved');
const rejected = (t: string): KindRequestSnapshot =>
    snap(t, 'completed', 'rejected', { outcomeReason: 'no' });

describe('computeOrderApproval', () => {
    it('is NOT_REQUIRED without requests or when every request was answered as not required', () => {
        expect(computeOrderApproval([]).state).toBe('NOT_REQUIRED');
        expect(computeOrderApproval([snap(CREDIT, 'not-required')]).state).toBe('NOT_REQUIRED');
    });

    const states = { open, approved, rejected };
    const names = Object.keys(states) as Array<keyof typeof states>;
    const expected = (c: string, f: string): string =>
        c === 'rejected' || f === 'rejected'
            ? 'NEEDS_MANAGER_DECISION'
            : c === 'open' || f === 'open'
              ? 'AWAITING_APPROVAL'
              : 'APPROVED';

    for (const c of names) {
        for (const f of names) {
            it(`credit ${c} + floor ${f} gives ${expected(c, f)}`, () => {
                const result = computeOrderApproval([states[c](CREDIT), states[f](FLOOR)]);
                expect(result.state).toBe(expected(c, f));
            });
        }
    }

    it('releases (APPROVED) only when every present kind is approved', () => {
        expect(computeOrderApproval([approved(CREDIT)]).state).toBe('APPROVED');
        expect(computeOrderApproval([approved(CREDIT), open(FLOOR)]).state).toBe(
            'AWAITING_APPROVAL',
        );
    });

    it('shows the reason and detail of the rejected kind; floor uses its own code', () => {
        expect(computeOrderApproval([rejected(CREDIT), open(FLOOR)])).toEqual({
            state: 'NEEDS_MANAGER_DECISION',
            reason: 'APPROVAL_REJECTED',
            detail: 'no',
        });
        expect(computeOrderApproval([approved(CREDIT), rejected(FLOOR)])).toEqual({
            state: 'NEEDS_MANAGER_DECISION',
            reason: 'PRICE_BELOW_FLOOR',
            detail: 'no',
        });
    });

    it('treats a failed request as a manager decision', () => {
        const failed = snap(FLOOR, 'failed', null, { httpStatus: 400, lastError: 'bad' });
        const result = computeOrderApproval([approved(CREDIT), failed]);
        expect(result).toMatchObject({ state: 'NEEDS_MANAGER_DECISION', reason: 'REQUEST_FAILED' });
    });

    it('ignores an older version of a kind', () => {
        const old = snap(FLOOR, 'completed', 'rejected', { version: 1 });
        const next = snap(FLOOR, 'accepted', null, { version: 2 });
        expect(computeOrderApproval([old, next, approved(CREDIT)]).state).toBe('AWAITING_APPROVAL');
        const newer = snap(FLOOR, 'completed', 'approved', { version: 3 });
        expect(computeOrderApproval([newer, old, approved(CREDIT)]).state).toBe('APPROVED');
    });

    it('ignores kinds that are no longer required', () => {
        const result = computeOrderApproval([approved(CREDIT), rejected(FLOOR)], {
            requiredTypes: new Set([CREDIT]),
        });
        expect(result.state).toBe('APPROVED');
        expect(computeOrderApproval([open(FLOOR)], { requiredTypes: new Set() }).state).toBe(
            'NOT_REQUIRED',
        );
    });

    it('a hold makes a settled or empty order wait for the manager, an open request still waits', () => {
        const holds = ['FLOOR_NO_MANAGER'] as const;
        const held = { state: 'NEEDS_MANAGER_DECISION', reason: 'FLOOR_NO_MANAGER', detail: null };
        expect(computeOrderApproval([approved(CREDIT)], { holds })).toEqual(held);
        expect(computeOrderApproval([], { holds })).toEqual(held);
        expect(computeOrderApproval([open(CREDIT)], { holds }).state).toBe('AWAITING_APPROVAL');
        expect(computeOrderApproval([rejected(CREDIT)], { holds }).reason).toBe(
            'APPROVAL_REJECTED',
        );
    });
});
