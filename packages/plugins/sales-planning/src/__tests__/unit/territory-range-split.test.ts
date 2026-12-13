import { describe, expect, it } from 'vitest';

import { customerFacts, splitSlices, windowsByCustomer } from '../../territory-range-split';
import type { RangeRow, SplitBase } from '../../territory-range-split';

const row = (c: string, p: string, from: string, to: string | null): RangeRow => ({
    unit: c,
    productErpId: p,
    validFrom: from,
    validTo: to,
});
const base = (manufacturerIds: string[] = []): SplitBase => ({
    manufacturerIds,
    productCategoryIds: [],
    customerGroupIds: [],
});
const segment = { from: '2026-12-01', to: '2026-12-31' };

const u = (erpId: string): string => `00000000-0000-4000-8000-000000000001|${erpId}`;

describe('windowsByCustomer', () => {
    it('cuts the ranges by the segment and shares a window between products with the same dates', () => {
        const w = windowsByCustomer(
            [
                row(u('c1'), 'p2', '2026-01-01', null),
                row(u('c1'), 'p1', '2026-01-01', null),
                row(u('c1'), 'p3', '2026-12-10', '2026-12-20'),
                row(u('c2'), 'p1', '2027-01-01', null),
                row('c3', 'p1', '2026-01-01', '2026-12-01'),
            ],
            segment,
            'UTC',
        );
        expect([...w.keys()]).toEqual([u('c1')]);
        expect(w.get(u('c1'))).toEqual([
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
    const windows = windowsByCustomer([row(u('c1'), 'p1', '2026-01-01', null)], segment, 'UTC');

    it('a primary plan reads all lines of the customer minus its range: 1,000,000 splits 800,000 and 200,000', () => {
        const slices = splitSlices('primary', [u('c1')], windows, base(['m1']));
        expect(slices.map(s => s.slice.sliceId)).toEqual(['a0', 'p0.0']);
        expect(slices[1].slice.condition).toEqual({
            productIds: ['p1'],
            manufacturerIds: ['m1'],
            productCategoryIds: [],
        });
        const minor = new Map([
            ['a0', 100_000_000],
            ['p0.0', 20_000_000],
        ]);
        const primary = customerFacts('primary', slices, minor, new Set([u('c1')]), true);
        const product = customerFacts(
            'product',
            splitSlices('product', [u('c1')], windows, base()),
            minor,
            new Set([u('c1')]),
            true,
        );
        expect(primary.get(u('c1'))).toBe(80_000_000);
        expect(product.get(u('c1'))).toBe(20_000_000);
        expect(primary.get(u('c1'))! + product.get(u('c1'))!).toBe(100_000_000);
    });

    it('a customer the limited answer has no row for gets no figure', () => {
        const slices = splitSlices('primary', [u('c1')], windows, base());
        expect(customerFacts('primary', slices, new Map(), new Set(), false).size).toBe(0);
        expect(customerFacts('primary', slices, new Map(), new Set(), true).get(u('c1'))).toBe(0);
    });

    it('a primary plan reads the customer with and without a window over lines on the same basis', () => {
        const slices = splitSlices('primary', [u('c1'), u('c2')], windows, base(['m1']));
        const all = slices.filter(s => s.kind === 'all');
        expect(all.map(s => s.customer)).toEqual([u('c1'), u('c2')]);
        expect(all.map(s => s.slice.condition)).toEqual([
            { manufacturerIds: ['m1'], productCategoryIds: [] },
            { manufacturerIds: ['m1'], productCategoryIds: [] },
        ]);
        expect(slices.filter(s => s.kind === 'part').map(s => s.customer)).toEqual([u('c1')]);
        const minor = new Map([
            ['a0', 100],
            ['p0.0', 30],
            ['a1', 40],
        ]);
        const facts = customerFacts('primary', slices, minor, new Set([u('c1'), u('c2')]), true);
        expect([facts.get(u('c1')), facts.get(u('c2'))]).toEqual([70, 40]);
    });

    it('a product plan has slices only for customers with a window', () => {
        expect(
            splitSlices('product', [u('c1'), u('c2')], windows, base()).map(s => s.customer),
        ).toEqual([u('c1')]);
    });
});

describe('splitSlices with several filters', () => {
    const windows = windowsByCustomer([row(u('c1'), 'p1', '2026-01-01', null)], segment, 'UTC');
    const filtered: SplitBase = {
        manufacturerIds: ['m1'],
        productCategoryIds: ['cat1', 'cat2'],
        customerGroupIds: ['g1'],
    };

    it.each(['primary', 'product'] as const)(
        'a %s plan puts brands, categories and groups on every slice, beside the customer',
        mode => {
            const slices = splitSlices(mode, [u('c1')], windows, filtered);
            expect(slices.map(s => s.kind)).toEqual(
                mode === 'primary' ? ['all', 'part'] : ['part'],
            );
            for (const { slice, kind } of slices) {
                expect(slice.customerIds).toEqual(['c1']);
                expect(slice.customerGroupIds).toEqual(['g1']);
                expect(slice.condition).toEqual({
                    manufacturerIds: ['m1'],
                    productCategoryIds: ['cat1', 'cat2'],
                    ...(kind === 'part' ? { productIds: ['p1'] } : {}),
                });
                expect(slice.negateCondition).toBeUndefined();
            }
        },
    );
});
