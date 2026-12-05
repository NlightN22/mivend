import { describe, expect, it } from 'vitest';
import { planRuleChange, type StoredRule } from 'shared';

const stored = (id: number, validFrom: string, validTo: string | null): StoredRule => ({
    id,
    exclude: false,
    validFrom,
    validTo,
    filter: { manufacturerIds: [1] },
});
const input = { exclude: false, filter: { manufacturerIds: [2] } };

describe('planRuleChange', () => {
    it('closes the open rules on the day and opens the new ones from it', () => {
        const plan = planRuleChange([stored(1, '2026-01-01', null)], [input], '2026-06-01');
        expect(plan.closed).toEqual([{ id: 1, validTo: '2026-06-01' }]);
        expect(plan.rows).toEqual([
            expect.objectContaining({ validFrom: '2026-01-01', validTo: '2026-06-01' }),
            expect.objectContaining({ validFrom: '2026-06-01', validTo: null }),
        ]);
    });

    it('closes a rule with a later end on the day', () => {
        const plan = planRuleChange([stored(1, '2026-01-01', '2026-12-01')], [], '2026-06-01');
        expect(plan.closed).toEqual([{ id: 1, validTo: '2026-06-01' }]);
    });

    it('voids a rule that has not started: it ends on its own start day', () => {
        const plan = planRuleChange([stored(1, '2026-09-01', null)], [input], '2026-06-01');
        expect(plan.closed).toEqual([{ id: 1, validTo: '2026-09-01' }]);
    });

    it('leaves a rule that already ended before the day alone', () => {
        const plan = planRuleChange([stored(1, '2026-01-01', '2026-03-01')], [], '2026-06-01');
        expect(plan.closed).toEqual([]);
    });

    it('refuses a new rule that ends on or before the day', () => {
        expect(() =>
            planRuleChange([], [{ ...input, validTo: '2026-06-01' }], '2026-06-01'),
        ).toThrow(/must end after/);
    });

    it('keeps a rule the change repeats, whatever the order of its lists, and inserts only the rest', () => {
        const old: StoredRule = {
            ...stored(1, '2026-01-01', null),
            filter: { properties: [[5], [3, 4]], manufacturerIds: [1, 2] },
        };
        const same = {
            exclude: false,
            filter: { manufacturerIds: [2, 1], properties: [[4, 3], [5]] },
        };
        const plan = planRuleChange([old], [same, input], '2026-06-01');
        expect(plan.kept).toEqual([1]);
        expect(plan.closed).toEqual([]);
        expect(plan.added).toEqual([input]);
    });

    it('does not keep a rule that starts later or ends differently', () => {
        const repeated = { exclude: false, filter: { manufacturerIds: [1] } };
        const pending = planRuleChange([stored(1, '2026-09-01', null)], [repeated], '2026-06-01');
        expect(pending.added).toEqual([repeated]);
        const ended = planRuleChange(
            [stored(1, '2026-01-01', '2026-12-01')],
            [repeated],
            '2026-06-01',
        );
        expect(ended.closed).toEqual([{ id: 1, validTo: '2026-06-01' }]);
    });
});
