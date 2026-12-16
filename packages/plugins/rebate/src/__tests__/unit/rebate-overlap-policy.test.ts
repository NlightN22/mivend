import { describe, expect, it } from 'vitest';

import {
    applyOverlapPolicy,
    totalPayout,
    type OverlapPolicy,
    type OverlapTarget,
} from '../../overlap/rebate-overlap-policy';

const A: OverlapTarget = { key: 'agreement:a', number: '100', amount: 3_000, base: 100_000 };
const B: OverlapTarget = { key: 'agreement:b', number: '101', amount: 5_000, base: 100_000 };
const policy = (patch: Partial<OverlapPolicy>): OverlapPolicy => ({
    mode: 'largest-benefit',
    capPercent: null,
    priority: [],
    ...patch,
});
const shares = (policyIn: OverlapPolicy, targets: OverlapTarget[]): number[] | undefined =>
    applyOverlapPolicy(policyIn, targets)?.entries.map(e => e.share);

describe('overlap policy', () => {
    it('largest benefit pays only the larger document', () => {
        expect(shares(policy({}), [A, B])).toEqual([0, 5_000]);
    });

    it('largest benefit breaks a tie by document number', () => {
        expect(shares(policy({}), [A, { ...B, amount: 3_000 }])).toEqual([3_000, 0]);
    });

    it('stacking pays every document', () => {
        expect(shares(policy({ mode: 'stacking' }), [A, B])).toEqual([3_000, 5_000]);
    });

    it('stacking is cut to the cap on the total rate, proportionally, exactly to the cap', () => {
        const outcome = applyOverlapPolicy(policy({ mode: 'cap', capPercent: 6 }), [A, B]);
        expect(outcome?.capAmount).toBe(6_000);
        const paid = outcome?.entries.map(e => e.share) ?? [];
        expect(paid.reduce((a, b) => a + b, 0)).toBe(6_000);
        expect(paid).toEqual([2_250, 3_750]);
    });

    it('a cap above the total changes nothing', () => {
        expect(shares(policy({ mode: 'cap', capPercent: 50 }), [A, B])).toEqual([3_000, 5_000]);
    });

    it('priority pays the first listed document that earns something', () => {
        const order = policy({ mode: 'priority', priority: ['agreement:a'] });
        expect(shares(order, [A, B])).toEqual([3_000, 0]);
        expect(shares(order, [{ ...A, amount: 0 }, B])).toEqual([0, 5_000]);
    });

    it('the cap also binds a single winner', () => {
        expect(shares(policy({ capPercent: 2 }), [A, B])).toEqual([0, 2_000]);
    });

    it('is unknown when any amount is unknown', () => {
        expect(applyOverlapPolicy(policy({}), [A, { ...B, amount: null }])).toBeNull();
    });

    it('records the target of every document next to its share', () => {
        const entries = applyOverlapPolicy(policy({}), [A, B])?.entries;
        expect(entries?.map(e => e.target)).toEqual([3_000, 5_000]);
    });

    it('total payout is unknown, not zero, when a maximum is missing', () => {
        expect(totalPayout([1_000, 2_000])).toBe(3_000);
        expect(totalPayout([1_000, null])).toBeNull();
    });
});
