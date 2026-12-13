import { describe, expect, it } from 'vitest';

import {
    conflictPartners,
    overlapsExisting,
    planBackfill,
    type DerivedMember,
    type ExistingMember,
} from '../../partner-territory/partner-territory-rules';

const derived = (
    partnerId: number,
    territoryId: number,
    channelId = 1,
    kind: 'primary' | 'product' = 'primary',
): DerivedMember => ({
    partnerId,
    territoryId,
    channelId,
    kind,
    validFrom: '2026-01-01',
});
const existing = (row: DerivedMember, validTo: string | null = null): ExistingMember => ({
    ...row,
    validTo,
});

describe('conflictPartners', () => {
    it('flags several primary territories of one channel only', () => {
        expect(
            conflictPartners([derived(1, 10), derived(1, 11), derived(2, 10), derived(2, 20, 2)]),
        ).toEqual([1]);
    });

    it('does not flag several product territories', () => {
        expect(
            conflictPartners([derived(1, 10, 1, 'product'), derived(1, 11, 1, 'product')]),
        ).toEqual([]);
    });
});

describe('planBackfill', () => {
    it('skips every row of a conflicting partner and starts members no earlier than the run day', () => {
        const plan = planBackfill(
            [derived(1, 10), derived(1, 11), derived(2, 10)],
            [],
            '2026-06-01',
        );
        expect(plan.conflictPartnerIds).toEqual([1]);
        expect(plan.toWrite).toEqual([{ ...derived(2, 10), validFrom: '2026-06-01' }]);
    });

    it('keeps a future start and counts rows that already exist', () => {
        const future = { ...derived(3, 10), validFrom: '2026-09-01' };
        const plan = planBackfill(
            [future, derived(4, 10)],
            [existing(derived(4, 10))],
            '2026-06-01',
        );
        expect(plan.toWrite).toEqual([future]);
        expect(plan.alreadyPresent).toBe(1);
    });
});

describe('overlapsExisting', () => {
    it('treats a primary member of another territory in the channel as taken, a closed one as free', () => {
        const row = derived(1, 10);
        expect(overlapsExisting(row, [existing(derived(1, 11))], '2026-06-01')).toBe(true);
        expect(overlapsExisting(row, [existing(derived(1, 11), '2026-06-01')], '2026-06-01')).toBe(
            false,
        );
    });

    it('treats a product member as taken only in the same territory', () => {
        const row = derived(1, 10, 1, 'product');
        expect(overlapsExisting(row, [existing(derived(1, 11, 1, 'product'))], '2026-06-01')).toBe(
            false,
        );
        expect(overlapsExisting(row, [existing(row)], '2026-06-01')).toBe(true);
    });
});
