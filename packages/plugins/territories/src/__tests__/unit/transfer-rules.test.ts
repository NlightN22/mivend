import { describe, expect, it } from 'vitest';

import { applyDateFor, assertEffectiveDate, needsApproval, planMove } from '../../transfer-rules';
import type { MoveRecord } from '../../transfer-rules';

const record = (over: Partial<MoveRecord>): MoveRecord => ({
    id: 1,
    territoryId: 10,
    counterpartyId: 100,
    validFrom: '2026-01-01',
    validTo: null,
    ...over,
});

describe('needsApproval', () => {
    it('is false only for one head on both sides', () => {
        expect(needsApproval('1', '1')).toBe(false);
        expect(needsApproval('1', '2')).toBe(true);
    });
});

describe('applyDateFor', () => {
    it('keeps a future date and moves a passed one to today', () => {
        expect(applyDateFor('2026-12-10', '2026-12-01')).toBe('2026-12-10');
        expect(applyDateFor('2026-11-01', '2026-12-01')).toBe('2026-12-01');
        expect(applyDateFor('2026-12-01', '2026-12-01')).toBe('2026-12-01');
    });
});

describe('assertEffectiveDate', () => {
    it('accepts today and later, refuses the past', () => {
        expect(assertEffectiveDate('2026-12-01', '2026-12-01')).toBe('2026-12-01');
        expect(() => assertEffectiveDate('2026-11-30', '2026-12-01')).toThrow(/past/);
    });
});

describe('planMove', () => {
    it('closes the open record of the source', () => {
        expect(planMove([record({})], [100], 10, '2026-12-01')).toEqual({
            closeIds: [1],
            problems: [],
        });
    });

    it('reports a counterparty that is not an open member of the source', () => {
        const closed = record({ validTo: '2026-06-01' });
        const elsewhere = record({ territoryId: 11 });
        expect(planMove([closed], [100], 10, '2026-12-01').problems).toHaveLength(1);
        expect(planMove([elsewhere], [100], 10, '2026-12-01').problems).toHaveLength(1);
        expect(planMove([], [100], 10, '2026-12-01').closeIds).toEqual([]);
    });

    it('refuses a day that is not after the start of the open record', () => {
        expect(planMove([record({})], [100], 10, '2026-01-01').problems[0]).toMatch(/joined/);
    });

    it('refuses a day that overlaps another record of the counterparty, but not an earlier closed one', () => {
        const future = record({ id: 2, territoryId: 12, validFrom: '2027-01-01', validTo: null });
        expect(planMove([record({}), future], [100], 10, '2026-12-01').problems[0]).toMatch(
            /overlaps/,
        );
        const past = record({
            id: 2,
            territoryId: 12,
            validFrom: '2025-01-01',
            validTo: '2025-06-01',
        });
        expect(planMove([record({}), past], [100], 10, '2026-12-01').problems).toEqual([]);
    });

    it('collects the problems of every counterparty', () => {
        const plan = planMove([record({})], [100, 200], 10, '2026-12-01');
        expect(plan.closeIds).toEqual([1]);
        expect(plan.problems).toHaveLength(1);
    });
});
