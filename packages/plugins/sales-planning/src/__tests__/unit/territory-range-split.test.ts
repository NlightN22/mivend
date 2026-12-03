import { describe, expect, it } from 'vitest';

import { overlaySplit } from '../../sales-plan-fact-calc';
import { customerFacts, splitSlices, windowsByCustomer } from '../../territory-range-split';
import type { RangeRow } from '../../territory-range-split';

const row = (c: string, p: string, from: string, to: string | null): RangeRow => ({
    customerErpId: c,
    productErpId: p,
    validFrom: from,
    validTo: to,
});
const segment = { from: '2026-12-01', to: '2026-12-31' };

describe('windowsByCustomer', () => {
    it('cuts the ranges by the segment and shares a window between products with the same dates', () => {
        const w = windowsByCustomer(
            [
                row('c1', 'p2', '2026-01-01', null),
                row('c1', 'p1', '2026-01-01', null),
                row('c1', 'p3', '2026-12-10', '2026-12-20'),
                row('c2', 'p1', '2027-01-01', null),
                row('c3', 'p1', '2026-01-01', '2026-12-01'),
            ],
            segment,
            'UTC',
        );
        expect([...w.keys()]).toEqual(['c1']);
        expect(w.get('c1')).toEqual([
            {
                productIds: ['p1', 'p2'],
                validFrom: new Date('2026-12-01T00:00:00Z'),
                validTo: new Date('2027-01-01T00:00:00Z'),
            },
            {
                productIds: ['p3'],
                validFrom: new Date('2026-12-10T00:00:00Z'),
                validTo: new Date('2026-12-20T00:00:00Z'),
            },
        ]);
    });
});

describe('splitSlices and customerFacts', () => {
    const windows = windowsByCustomer([row('c1', 'p1', '2026-01-01', null)], segment, 'UTC');

    it('a primary plan reads all lines of the customer minus its range: 1,000,000 splits 800,000 and 200,000', () => {
        const slices = splitSlices('primary', windows, ['m1']);
        expect(slices.map(s => s.slice.sliceId)).toEqual(['a0', 'p0.0']);
        expect(slices[1].slice.condition).toEqual({ productIds: ['p1'], manufacturerIds: ['m1'] });
        const minor = new Map([
            ['a0', 100_000_000],
            ['p0.0', 20_000_000],
        ]);
        const primary = customerFacts('primary', slices, minor, new Set(['c1']), true);
        const product = customerFacts(
            'product',
            splitSlices('product', windows, []),
            minor,
            new Set(['c1']),
            true,
        );
        expect(primary.get('c1')).toBe(80_000_000);
        expect(product.get('c1')).toBe(20_000_000);
        expect(primary.get('c1')! + product.get('c1')!).toBe(100_000_000);
    });

    it('a customer the limited answer has no row for gets no figure', () => {
        const slices = splitSlices('primary', windows, []);
        expect(customerFacts('primary', slices, new Map(), new Set(), false).size).toBe(0);
        expect(customerFacts('primary', slices, new Map(), new Set(), true).get('c1')).toBe(0);
    });
});

describe('overlaySplit', () => {
    const base = {
        values: new Map([
            ['c1', 5],
            ['c2', 7],
        ]),
        complete: true,
        currency: 'RUB',
    };
    const split = { values: new Map([['c1', 2]]), complete: true, currency: 'RUB' };

    it('replaces the split customers and keeps the others', () => {
        expect(overlaySplit(base, split, false)?.values).toEqual(
            new Map([
                ['c1', 2],
                ['c2', 7],
            ]),
        );
    });

    it('a product plan is the split alone, a missing base gives nothing', () => {
        expect(overlaySplit(null, split, true)).toBe(split);
        expect(overlaySplit(null, split, false)).toBeNull();
        expect(overlaySplit(base, { ...split, complete: false }, false)?.complete).toBe(false);
    });
});
