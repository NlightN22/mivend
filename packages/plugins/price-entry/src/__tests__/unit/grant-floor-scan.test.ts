import { describe, expect, it } from 'vitest';

import { classifyFloorLines, discountedPrice } from '../../grant-floor-scan';

const refs = (entries: Array<[string, number]>) => new Map(entries);
const floors = (entries: Array<[string, number | null, number]>) =>
    new Map(entries.map(([id, floorPrice, purchasePrice]) => [id, { floorPrice, purchasePrice }]));

describe('discountedPrice', () => {
    it('is always a whole number of minor units, whatever the reference price is', () => {
        for (const reference of [999.5, 10_000.25, 1, 3])
            for (const percent of [0.5, 7, 33.3333, 99.99])
                expect(Number.isInteger(discountedPrice(reference, percent))).toBe(true);
    });

    it('rounds like the catalog resolution', () => {
        expect(discountedPrice(10_000, 7)).toBe(9_300);
        expect(discountedPrice(999, 10)).toBe(899);
    });
});

describe('classifyFloorLines', () => {
    it('flags only the positions whose discounted price falls under the floor', () => {
        const lines = classifyFloorLines(
            ['1', '2', '3'],
            refs([
                ['1', 10_000],
                ['2', 10_000],
                ['3', 10_000],
            ]),
            floors([
                ['1', 9_000, 8_000],
                ['2', 9_500, 8_500],
                ['3', 9_300, 8_300],
            ]),
            7,
        );
        expect(lines.map(l => [l.variantId, l.reason, l.unitPrice, l.floorPrice])).toEqual([
            ['2', 'below-floor', 9_300, 9_500],
        ]);
    });

    it('does not flag a price exactly at the floor', () => {
        expect(
            classifyFloorLines(['1'], refs([['1', 10_000]]), floors([['1', 9_300, 8_000]]), 7),
        ).toEqual([]);
    });

    it('flags a position without a floor or without any purchase entry as no-floor, never as safe', () => {
        const lines = classifyFloorLines(
            ['1', '2'],
            refs([
                ['1', 10_000],
                ['2', 10_000],
            ]),
            floors([['1', null, 8_000]]),
            7,
        );
        expect(lines).toMatchObject([
            { variantId: '1', reason: 'no-floor', floorPrice: null, purchasePrice: 8_000 },
            { variantId: '2', reason: 'no-floor', floorPrice: null, purchasePrice: null },
        ]);
    });

    it('skips a position the grant does not price (no reference price)', () => {
        expect(classifyFloorLines(['1'], refs([]), floors([['1', 9_000, 8_000]]), 7)).toEqual([]);
    });
});
