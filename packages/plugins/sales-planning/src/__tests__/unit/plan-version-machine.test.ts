import { describe, expect, it } from 'vitest';

import { assertTransition, canTransition, statusOfOutcome } from '../../plan-version-machine';
import { PLAN_VERSION_STATUSES, planVersionNumber } from '../../types';

describe('plan version lifecycle', () => {
    it('lets a draft be submitted or withdrawn and nothing else', () => {
        expect(canTransition('draft', 'submitted')).toBe(true);
        expect(canTransition('draft', 'cancelled')).toBe(true);
        expect(canTransition('draft', 'approved')).toBe(false);
    });

    it('lets a submitted version be decided four ways', () => {
        for (const to of ['approved', 'returned', 'rejected', 'cancelled'] as const) {
            expect(canTransition('submitted', to), to).toBe(true);
        }
        expect(canTransition('submitted', 'draft')).toBe(false);
    });

    it('lets an approved version only be superseded', () => {
        expect(canTransition('approved', 'superseded')).toBe(true);
        expect(canTransition('approved', 'draft')).toBe(false);
        expect(canTransition('approved', 'rejected')).toBe(false);
    });

    it.each(['returned', 'rejected', 'cancelled', 'superseded'] as const)(
        'treats %s as closed',
        status => {
            for (const to of PLAN_VERSION_STATUSES) expect(canTransition(status, to)).toBe(false);
        },
    );

    it('throws on a forbidden transition', () => {
        expect(() => assertTransition('approved', 'draft')).toThrow(/cannot go from approved/);
    });

    it('maps a decision outcome to the status of the same name', () => {
        expect(statusOfOutcome('returned')).toBe('returned');
    });

    it('numbers a revision after its plan number', () => {
        expect(planVersionNumber('0010000042', 3)).toBe('0010000042-03');
    });
});
