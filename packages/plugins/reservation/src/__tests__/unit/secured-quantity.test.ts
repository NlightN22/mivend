import { describe, expect, it } from 'vitest';

import { secureLines, type DemandLine, type StockSnapshot } from '../../secured-quantity';

const snapshot = (over: Partial<StockSnapshot> = {}): StockSnapshot => ({
    free: new Map([
        [
            'v1',
            new Map([
                ['a', 6],
                ['b', 4],
            ]),
        ],
    ]),
    held: new Map(),
    reserved: new Set(),
    caps: new Map(),
    ...over,
});
const line = (lineId: string | null, quantity: number, variantId = 'v1'): DemandLine => ({
    lineId,
    variantId,
    quantity,
});

describe('secureLines (#514)', () => {
    it('counts at most the free stock of the best single warehouse, never the sum', () => {
        expect(secureLines(snapshot(), [line('1', 20)])).toEqual([6]);
        expect(secureLines(snapshot(), [line('1', 3)])).toEqual([3]);
        expect(secureLines(snapshot(), [line('1', 3, 'v2')])).toEqual([0]);
    });

    it('does not count the same free units twice for two lines of one variant', () => {
        expect(secureLines(snapshot(), [line('1', 5), line('2', 5), line('3', 5)])).toEqual([
            5, 4, 1,
        ]);
    });

    it('adds a soft hold, which free stock already excludes, to the free stock', () => {
        const held = new Map([['1', 3]]);
        expect(secureLines(snapshot({ held }), [line('1', 20)])).toEqual([9]);
        expect(secureLines(snapshot({ held }), [line('1', 2)])).toEqual([2]);
    });

    it("caps at the line's organization stock, shared by lines of one pool", () => {
        const cap = { pool: 'org-1:p-1', units: 7 };
        const caps = new Map([
            ['1', cap],
            ['2', cap],
        ]);
        expect(secureLines(snapshot({ caps }), [line('1', 5), line('2', 5)])).toEqual([5, 2]);
    });

    it('counts the reserved quantity of a reserved line and free stock for a line without one', () => {
        const reserved = snapshot({ held: new Map([['1', 3]]), reserved: new Set(['1']) });
        expect(secureLines(reserved, [line('1', 10), line('2', 5)])).toEqual([3, 5]);
        expect(secureLines(reserved, [line('1', 2)])).toEqual([2]);
    });

    it('takes the organization stock of reserved lines before the others', () => {
        const cap = { pool: 'org-1:p-1', units: 7 };
        const caps = new Map([
            ['1', cap],
            ['2', cap],
        ]);
        const reserved = snapshot({ caps, held: new Map([['2', 5]]), reserved: new Set(['2']) });
        expect(secureLines(reserved, [line('1', 5), line('2', 5)])).toEqual([2, 5]);
    });
});
