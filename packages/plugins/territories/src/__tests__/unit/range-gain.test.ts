import { describe, expect, it } from 'vitest';

import { gainedPairs, type SlicePair } from '../../product/range-gain';

const pair = (cp: number, product: number, from: string, to: string | null = null): SlicePair => ({
    counterpartyId: cp,
    productId: product,
    validFrom: from,
    validTo: to,
});

describe('gainedPairs', () => {
    it('is null when nothing new is held', () => {
        expect(gainedPairs([pair(1, 1, '2026-01-01')], [pair(1, 1, '2026-01-01')])).toBeNull();
        expect(
            gainedPairs([pair(1, 1, '2026-01-01')], [pair(1, 1, '2026-02-01', '2026-03-01')]),
        ).toBeNull();
    });

    it('reports only the pairs the stored ones did not cover, with the earliest start', () => {
        const gain = gainedPairs(
            [pair(1, 1, '2026-01-01')],
            [pair(1, 1, '2026-01-01'), pair(1, 2, '2026-03-01'), pair(2, 3, '2026-02-01')],
        );
        expect(gain).toEqual({
            from: '2026-02-01',
            pairs: 2,
            counterpartyIds: [1, 2],
            productIds: [2, 3],
        });
    });

    it('counts a widened period as a gain but a narrowed one as none', () => {
        expect(
            gainedPairs(
                [pair(1, 1, '2026-02-01', '2026-03-01')],
                [pair(1, 1, '2026-01-01', '2026-03-01')],
            )?.pairs,
        ).toBe(1);
        expect(
            gainedPairs([pair(1, 1, '2026-01-01')], [pair(1, 1, '2026-01-01', '2026-03-01')]),
        ).toBeNull();
    });
});
