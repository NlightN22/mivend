import { describe, expect, it } from 'vitest';

import {
    overlapsExisting,
    planBackfill,
    resolveMembers,
    type DerivedMember,
    type ExistingMember,
    type MemberSource,
} from '../../partner-territory/partner-territory-rules';

const src = (
    partnerId: number,
    counterpartyId: number,
    territoryId: number,
    linkFrom = '2020-01-01',
    channelId = 1,
    kind: 'primary' | 'product' = 'primary',
): MemberSource => ({
    partnerId,
    counterpartyId,
    linkFrom,
    territoryId,
    channelId,
    kind,
    validFrom: '2026-01-01',
});
const member = (row: DerivedMember, validTo: string | null = null): ExistingMember => ({
    partnerId: row.partnerId,
    territoryId: row.territoryId,
    channelId: row.channelId,
    kind: row.kind,
    validFrom: row.validFrom,
    validTo,
});

describe('resolveMembers', () => {
    it('takes the territory of the counterparty with the earliest link', () => {
        const { members, resolved } = resolveMembers([
            src(1, 5, 10, '2021-01-01'),
            src(1, 6, 11, '2020-06-01'),
        ]);
        expect(members.map(m => m.territoryId)).toEqual([11]);
        expect(resolved).toEqual([
            { partnerId: 1, channelId: 1, chosenTerritoryId: 11, movedCounterpartyCount: 1 },
        ]);
    });

    it('breaks a tie of the link date by the lowest counterparty id', () => {
        const { members } = resolveMembers([src(1, 9, 10), src(1, 4, 11), src(1, 7, 12)]);
        expect(members.map(m => m.territoryId)).toEqual([11]);
    });

    it('counts distinct counterparties that leave the chosen territory and not those that stay', () => {
        const { resolved } = resolveMembers([
            src(1, 1, 10),
            src(1, 2, 10),
            src(1, 3, 11),
            src(1, 4, 12),
        ]);
        expect(resolved[0].movedCounterpartyCount).toBe(2);
    });

    it('is no conflict when all counterparties share a territory', () => {
        const { members, resolved } = resolveMembers([src(1, 1, 10), src(1, 2, 10)]);
        expect(members).toHaveLength(1);
        expect(resolved).toEqual([]);
    });

    it('decides every channel by the first counterparty that has a member in it', () => {
        const { members, resolved } = resolveMembers([
            src(1, 1, 10, '2020-01-01', 1),
            src(1, 2, 11, '2021-01-01', 1),
            src(1, 2, 20, '2021-01-01', 2),
            src(1, 3, 21, '2022-01-01', 2),
        ]);
        expect(members.map(m => `${m.channelId}:${m.territoryId}`).sort()).toEqual([
            '1:10',
            '2:20',
        ]);
        expect(resolved.map(r => [r.channelId, r.chosenTerritoryId])).toEqual([
            [1, 10],
            [2, 20],
        ]);
    });

    it('never makes a conflict of product members: one per partner and territory', () => {
        const { members, resolved } = resolveMembers([
            src(1, 1, 30, '2020-01-01', 1, 'product'),
            src(1, 2, 30, '2020-01-01', 1, 'product'),
            src(1, 3, 31, '2020-01-01', 1, 'product'),
        ]);
        expect(members.map(m => m.territoryId).sort()).toEqual([30, 31]);
        expect(resolved).toEqual([]);
    });
});

describe('planBackfill', () => {
    it('writes the chosen member from the run day and keeps a future start', () => {
        const future = { ...src(3, 1, 10), validFrom: '2026-09-01' };
        const plan = planBackfill([src(2, 1, 10), future], [], '2026-06-01');
        expect(plan.toWrite.map(m => [m.partnerId, m.validFrom])).toEqual([
            [2, '2026-06-01'],
            [3, '2026-09-01'],
        ]);
    });

    it('counts rows that already exist and writes none for them', () => {
        const row = src(4, 1, 10);
        const plan = planBackfill([row, src(4, 2, 11)], [member(row)], '2026-06-01');
        expect(plan.toWrite).toEqual([]);
        expect(plan.alreadyPresent).toBe(1);
        expect(plan.resolved).toHaveLength(1);
    });
});

describe('overlapsExisting', () => {
    it('treats a primary member of another territory in the channel as taken, a closed one as free', () => {
        const row = src(1, 1, 10);
        expect(overlapsExisting(row, [member(src(1, 1, 11))], '2026-06-01')).toBe(true);
        expect(overlapsExisting(row, [member(src(1, 1, 11), '2026-06-01')], '2026-06-01')).toBe(
            false,
        );
    });

    it('treats a product member as taken only in the same territory', () => {
        const row = src(1, 1, 10, '2020-01-01', 1, 'product');
        expect(
            overlapsExisting(
                row,
                [member(src(1, 1, 11, '2020-01-01', 1, 'product'))],
                '2026-06-01',
            ),
        ).toBe(false);
        expect(overlapsExisting(row, [member(row)], '2026-06-01')).toBe(true);
    });
});
