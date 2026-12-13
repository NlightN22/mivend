import { describe, expect, it } from 'vitest';

import { CREDIT_PLACEMENT_CASES, PLACEMENT_CASES, placementCaseCode } from '../../placement-cases';
import {
    evaluateCreditPlacementCase,
    evaluatePlacementCase,
} from '../../placement-confirmation.check';
import { decidePlacement } from '../../placement-policy';

const base = {
    form: 'cash' as const,
    limitControlled: true,
    exceeded: false,
    allowExceeding: false,
    acknowledged: false,
};

describe('placement cases table', () => {
    it('holds the eight distinct cases with stable codes', () => {
        expect(PLACEMENT_CASES).toHaveLength(8);
        expect(new Set(PLACEMENT_CASES.map(c => c.code)).size).toBe(8);
        for (const c of PLACEMENT_CASES) expect(placementCaseCode(c)).toBe(c.code);
        expect(PLACEMENT_CASES.map(c => c.code)).toContain(
            'payment.confirmation.cash.pickup.deferred',
        );
    });

    it('yields a finding only for the case the order falls into', () => {
        const [own, other] = PLACEMENT_CASES;
        expect(evaluatePlacementCase(own, own)).toHaveLength(1);
        expect(evaluatePlacementCase(own, other)).toEqual([]);
        expect(evaluatePlacementCase(own, undefined)).toEqual([]);
        expect(evaluatePlacementCase(own, null)).toEqual([]);
    });
});

describe('decidePlacement layers', () => {
    it('keeps today behaviour without a matrix hold', () => {
        expect(decidePlacement(base).route).toBe('erp-now');
        expect(decidePlacement({ ...base, confirmationHold: false }).route).toBe('erp-now');
    });

    it('sends a matrix hold to a manager when the limit is not exceeded', () => {
        const d = decidePlacement({ ...base, confirmationHold: true });
        expect(d).toMatchObject({ route: 'manager-confirmation', creditLimitExceeded: false });
    });

    it('lets the exceeded limit decide over the matrix', () => {
        const d = decidePlacement({
            ...base,
            exceeded: true,
            allowExceeding: true,
            acknowledged: true,
            confirmationHold: true,
        });
        expect(d).toMatchObject({ route: 'manager-confirmation', creditLimitExceeded: true });
    });

    it('ignores the matrix for a card payment', () => {
        expect(decidePlacement({ ...base, form: 'card', confirmationHold: true }).route).toBe(
            'after-payment',
        );
    });
});

describe('credit placement cases', () => {
    const overLimit = { ...base, exceeded: true };

    it('keeps the hold when no policy row says otherwise', () => {
        expect(decidePlacement(overLimit).route).toBe('manager-confirmation');
        expect(decidePlacement({ ...overLimit, exceeded: false, overdue: true }).route).toBe(
            'manager-confirmation',
        );
    });

    it('lets a softer limit row send an over-limit order on, still flagged as exceeded', () => {
        const d = decidePlacement({ ...overLimit, limitHold: false });
        expect(d).toMatchObject({ route: 'erp-now', creditLimitExceeded: true });
    });

    it('lets a softer overdue row send an overdue order on', () => {
        const d = decidePlacement({ ...base, overdue: true, overdueHold: false });
        expect(d).toMatchObject({ route: 'erp-now', creditOverdue: true });
    });

    it('holds when only one of two reasons is softened', () => {
        const d = decidePlacement({ ...overLimit, overdue: true, limitHold: false });
        expect(d.route).toBe('manager-confirmation');
    });

    it('keeps the manager route for a below-floor line even when the limit row is softer', () => {
        const d = decidePlacement({ ...overLimit, limitHold: false, floorApproval: true });
        expect(d.route).toBe('manager-confirmation');
    });

    it('yields a finding only for its own reason', () => {
        const [limit, overdue] = CREDIT_PLACEMENT_CASES;
        expect(evaluateCreditPlacementCase(limit, { reason: 'limit-exceeded' })).toHaveLength(1);
        expect(evaluateCreditPlacementCase(limit, { reason: 'overdue' })).toEqual([]);
        expect(evaluateCreditPlacementCase(overdue, { reason: 'overdue' })).toHaveLength(1);
        expect(evaluateCreditPlacementCase(limit, undefined)).toEqual([]);
    });

    it('does not collide with the confirmation matrix', () => {
        const codes = [...PLACEMENT_CASES, ...CREDIT_PLACEMENT_CASES].map(c => c.code);
        expect(new Set(codes).size).toBe(codes.length);
        expect(evaluatePlacementCase(PLACEMENT_CASES[0], { reason: 'overdue' } as never)).toEqual(
            [],
        );
    });
});
