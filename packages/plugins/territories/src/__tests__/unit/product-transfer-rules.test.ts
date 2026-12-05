import { describe, expect, it } from 'vitest';
import type { StoredRule } from 'shared';

import {
    normalizeSelection,
    openRuleCount,
    planTransferRules,
    rangeBlockers,
    sameProducts,
    type RangeSets,
} from '../../product/product-transfer-rules';

const DAY = '2099-01-01';
const rule = (
    id: number,
    exclude: boolean,
    brand: number,
    validFrom = '2026-01-01',
): StoredRule => ({
    id,
    exclude,
    validFrom,
    validTo: null,
    filter: { manufacturerIds: [brand] },
});

describe('normalizeSelection', () => {
    it('refuses an empty selection and an empty filter', () => {
        expect(() => normalizeSelection([])).toThrow(/Choose the products/);
        expect(() => normalizeSelection([{}])).toThrow(/at least one condition/);
    });
});

describe('planTransferRules', () => {
    const selection = normalizeSelection([{ manufacturerIds: [10] }]);

    it('adds an excluding rule on the source and an including one on the target', () => {
        const source = planTransferRules([rule(1, false, 20)], selection, DAY, 'source', true);
        const target = planTransferRules([], selection, DAY, 'target', true);
        expect(source.added).toEqual([
            { exclude: true, validFrom: DAY, validTo: null, filter: { manufacturerIds: [10] } },
        ]);
        expect(target.added[0].exclude).toBe(false);
        expect(source.closed).toEqual([]);
    });

    it('closes the repeated rule of the opposite effect, so a range can move back', () => {
        const source = planTransferRules([rule(1, false, 10)], selection, DAY, 'source', false);
        const target = planTransferRules(
            [rule(2, true, 10), rule(3, false, 10, '2099-06-01')],
            selection,
            DAY,
            'target',
            false,
        );
        expect(source.closed).toEqual([{ id: 1, validTo: DAY }]);
        // Only the excluding rule closes on the target; the including one stays.
        expect(target.closed).toEqual([{ id: 2, validTo: DAY }]);
        expect(openRuleCount(target.rows, DAY)).toBe(1);
    });

    it('a rule that has not started ends on its own start day', () => {
        const plan = planTransferRules(
            [rule(1, false, 10, '2099-06-01')],
            selection,
            DAY,
            'source',
            false,
        );
        expect(plan.closed).toEqual([{ id: 1, validTo: '2099-06-01' }]);
        expect(openRuleCount(plan.rows, DAY)).toBe(0);
    });
});

describe('rangeBlockers', () => {
    const OPEN = '{[2099-01-01,)}';
    const UNTIL = '{[2099-01-01,2099-06-01)}';
    const LATE = '{[2099-06-01,)}';
    const all = (...ids: number[]): Map<number, string> => new Map(ids.map(id => [id, OPEN]));
    const sets = (over: Partial<RangeSets> = {}): RangeSets => ({
        moved: new Set([1]),
        sourceStored: all(1, 2),
        sourceAfter: all(2),
        targetExpected: all(1, 3),
        targetAfter: all(1, 3),
        ...over,
    });

    it('passes an exact move', () => {
        expect(rangeBlockers(sets())).toEqual([]);
    });

    it('names what is not exact', () => {
        expect(rangeBlockers(sets({ moved: new Set() }))).toEqual([
            { code: 'nothing_to_move', count: 0 },
        ]);
        expect(rangeBlockers(sets({ sourceAfter: all(2, 9) }))).toEqual([
            { code: 'source_drift', count: 1 },
        ]);
        expect(rangeBlockers(sets({ targetAfter: all(3) }))).toEqual([
            { code: 'target_excluded', count: 1 },
        ]);
        expect(rangeBlockers(sets({ targetAfter: all(1, 3, 7) }))).toEqual([
            { code: 'target_extra', count: 1 },
        ]);
    });

    it('compares the days, not only the products', () => {
        const ending = new Map([
            [1, UNTIL],
            [3, OPEN],
        ]);
        expect(rangeBlockers(sets({ targetExpected: ending }))).toEqual([
            { code: 'target_extra', count: 1 },
        ]);
        const late = new Map([
            [1, LATE],
            [3, OPEN],
        ]);
        expect(rangeBlockers(sets({ targetAfter: late }))).toEqual([
            { code: 'target_excluded', count: 1 },
        ]);
        const kept = new Map([[2, UNTIL]]);
        expect(rangeBlockers(sets({ sourceAfter: kept }))).toEqual([
            { code: 'source_drift', count: 1 },
        ]);
    });
});

describe('sameProducts', () => {
    it('compares the sets', () => {
        expect(sameProducts([1, 2], [2, 1])).toBe(true);
        expect(sameProducts([1, 2], [1, 3])).toBe(false);
        expect(sameProducts([1], [1, 2])).toBe(false);
    });
});
