import { describe, expect, it } from 'vitest';

import {
    assertAssignments,
    assignmentTotals,
    isPinnedKind,
    pinVerdict,
} from '../../assignment/company-assignment-rules';

const metrics = new Set(['turnover']);

describe('company assignment rules', () => {
    it('accepts one assignment per territory and KPI', () => {
        expect(() =>
            assertAssignments(
                [
                    { territoryId: 1, metric: 'turnover', amount: 10 },
                    { territoryId: 2, metric: 'turnover', amount: 0 },
                ],
                metrics,
            ),
        ).not.toThrow();
    });

    it.each([
        [{ territoryId: 1, metric: 'turnover', amount: -1 }],
        [{ territoryId: 1, metric: 'turnover', amount: 1.5 }],
        [{ territoryId: 1, metric: 'weight_kg', amount: 1 }],
    ])('refuses %j', item => {
        expect(() => assertAssignments([item], metrics)).toThrow();
    });

    it('refuses a repeated territory and KPI', () => {
        const item = { territoryId: 1, metric: 'turnover', amount: 1 };
        expect(() => assertAssignments([item, item], metrics)).toThrow(/One assignment/);
    });

    it('reports the part not assigned, a surplus as negative', () => {
        expect(assignmentTotals(1000, [300, 200])).toEqual({
            assignedToHeads: 500,
            notAssigned: 500,
        });
        expect(assignmentTotals(100, [300])).toEqual({ assignedToHeads: 300, notAssigned: -200 });
    });

    it('pins the top department line and head lines only', () => {
        expect(isPinnedKind({ kind: 'head', parentLineId: 2 })).toBe(true);
        expect(isPinnedKind({ kind: 'department', parentLineId: null })).toBe(true);
        expect(isPinnedKind({ kind: 'manager', parentLineId: 2 })).toBe(false);
    });

    it('refuses a changed pinned line, keeps one at the pin, sets an untouched one', () => {
        const zero = { targetAmount: 0, amount: 0 };
        const pin = { targetAmount: 70, amount: 70 };
        expect(pinVerdict(zero, { targetAmount: 5, amount: 5 }, 70)).toBe('refuse');
        expect(pinVerdict(zero, pin, 70)).toBe('keep');
        expect(pinVerdict(zero, zero, 70)).toBe('set');
    });
});
