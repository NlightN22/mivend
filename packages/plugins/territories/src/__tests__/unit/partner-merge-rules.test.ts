import { describe, expect, it } from 'vitest';

import { planMerge, planSplit } from '../../partner-territory/partner-merge-rules';
import type { ExistingMember } from '../../partner-territory/partner-territory-rules';

const member = (over: Partial<ExistingMember>): ExistingMember => ({
    partnerId: 1,
    territoryId: 10,
    channelId: 100,
    kind: 'primary',
    validFrom: '2026-01-01',
    validTo: null,
    ...over,
});

const DAY = '2026-12-01';

describe('planMerge', () => {
    it('moves a source member the target does not hold to the target from the day', () => {
        expect(planMerge([member({})], [], 2, DAY)).toEqual({
            toAdd: [
                { partnerId: 2, territoryId: 10, channelId: 100, kind: 'primary', validFrom: DAY },
            ],
            conflicts: [],
        });
    });

    it('keeps a member that starts later on its own start day', () => {
        const plan = planMerge([member({ validFrom: '2027-01-01' })], [], 2, DAY);
        expect(plan.toAdd[0].validFrom).toBe('2027-01-01');
    });

    it('adds nothing when the target is already in the same territory of the channel', () => {
        const plan = planMerge([member({})], [member({ partnerId: 2 })], 2, DAY);
        expect(plan).toEqual({ toAdd: [], conflicts: [] });
    });

    it('names a conflict when the target holds another primary territory of the channel', () => {
        const plan = planMerge([member({})], [member({ partnerId: 2, territoryId: 11 })], 2, DAY);
        expect(plan.toAdd).toEqual([]);
        expect(plan.conflicts).toEqual([
            { channelId: 100, sourceTerritoryId: 10, targetTerritoryId: 11 },
        ]);
    });

    it('names a conflict when the target holds a primary territory of another channel', () => {
        const other = member({ partnerId: 2, channelId: 200, territoryId: 20 });
        const plan = planMerge([member({})], [other], 2, DAY);
        expect(plan.toAdd).toEqual([]);
        expect(plan.conflicts).toHaveLength(1);
    });

    it('treats a product member by its territory', () => {
        const product = member({ kind: 'product', territoryId: 30 });
        const held = member({ partnerId: 2, kind: 'product', territoryId: 31 });
        expect(planMerge([product], [held], 2, DAY).toAdd).toHaveLength(1);
        expect(planMerge([product], [{ ...held, territoryId: 30 }], 2, DAY).toAdd).toHaveLength(0);
    });
});

describe('planSplit', () => {
    it('copies every member to the new partner from the day', () => {
        const rows = planSplit([member({}), member({ kind: 'product', territoryId: 30 })], 9, DAY);
        expect(rows.map(r => [r.partnerId, r.territoryId, r.kind, r.validFrom])).toEqual([
            [9, 10, 'primary', DAY],
            [9, 30, 'product', DAY],
        ]);
    });
});
