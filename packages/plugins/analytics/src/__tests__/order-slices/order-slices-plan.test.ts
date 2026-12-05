import { QueryTooLargeError } from 'shared';
import { describe, expect, it } from 'vitest';

import { expandSlices, packCalls } from '../../order-slices/order-slices-plan';
import type { TurnoverSlice } from '../../order-slices/order-slices.types';

const ids = (n: number, prefix = 'c'): string[] =>
    Array.from({ length: n }, (_, i) => `${prefix}${i}`);
const slice = (sliceId: string, customers = 1, products = 0): TurnoverSlice => ({
    sliceId,
    customerIds: ids(customers),
    condition: products ? { productIds: ids(products, 'p') } : undefined,
});

describe('slice plan', () => {
    it('keeps at most 80 slices in a call', () => {
        const calls = packCalls(
            expandSlices(Array.from({ length: 170 }, (_, i) => slice(`s${i}`))),
        );
        expect(calls.map(c => c.length)).toEqual([80, 80, 10]);
    });

    it('takes a smaller slice ceiling and counts the ids of include and exclude conditions', () => {
        expect(
            packCalls(expandSlices(Array.from({ length: 50 }, (_, i) => slice(`s${i}`))), 40).map(
                c => c.length,
            ),
        ).toEqual([40, 10]);
        const wide = (id: string): TurnoverSlice => ({
            ...slice(id),
            includeConditions: [{ productIds: ids(10_000, 'i') }, { productIds: ids(10_000, 'j') }],
            excludeConditions: [{ manufacturerIds: ids(10_000, 'm') }],
        });
        expect(packCalls(expandSlices([wide('a'), wide('b')]))).toHaveLength(2);
        const tooLong = { ...slice('c'), includeConditions: [{ productIds: ids(10_001) }] };
        expect(() => expandSlices([tooLong])).toThrow(QueryTooLargeError);
    });

    it('keeps a call within 50000 ids', () => {
        const calls = packCalls(
            expandSlices(Array.from({ length: 6 }, (_, i) => slice(`s${i}`, 1, 9000))),
        );
        expect(calls.map(c => c.length)).toEqual([5, 1]);
    });

    it('splits a slice with more than 10000 customers into disjoint chunks of the same origin', () => {
        const wire = expandSlices([slice('big', 25_000)]);
        expect(wire.map(w => w.slice.customerIds.length)).toEqual([10_000, 10_000, 5_000]);
        expect(new Set(wire.map(w => w.slice.sliceId)).size).toBe(3);
        expect(new Set(wire.map(w => w.origin))).toEqual(new Set(['big']));
    });

    it('keeps a slice of managers alone and counts its ids', () => {
        const managers = {
            sliceId: 'm',
            customerIds: [],
            counterpartyAnyManagerIds: ids(10_000, 'm'),
        };
        expect(expandSlices([managers])).toHaveLength(1);
        const calls = packCalls(
            expandSlices(Array.from({ length: 6 }, (_, i) => ({ ...managers, sliceId: `m${i}` }))),
        );
        expect(calls.map(c => c.length)).toEqual([5, 1]);
        expect(() =>
            expandSlices([{ ...managers, counterpartyAnyManagerIds: ids(10_001, 'm') }]),
        ).toThrow(QueryTooLargeError);
    });

    it('answers too large for a condition list above 10000 ids and for too many calls', () => {
        expect(() => expandSlices([slice('s', 1, 10_001)])).toThrow(QueryTooLargeError);
        const many = expandSlices(Array.from({ length: 80 * 25 + 1 }, (_, i) => slice(`s${i}`)));
        expect(() => packCalls(many)).toThrow(QueryTooLargeError);
    });

    it('counts customer groups and property value ids against the list and call limits', () => {
        const heavy = (sliceId: string): TurnoverSlice => ({
            sliceId,
            customerIds: ['c'],
            customerGroupIds: ids(4000, 'g'),
            condition: { propertyFilters: [{ propertyId: 'x', valueIds: ids(5000, 'v') }] },
        });
        const calls = packCalls(expandSlices(Array.from({ length: 6 }, (_, i) => heavy(`s${i}`))));
        expect(calls.map(c => c.length)).toEqual([5, 1]);
        const over = ids(10_001, 'v');
        expect(() => expandSlices([{ ...slice('s'), customerGroupIds: over }])).toThrow(
            QueryTooLargeError,
        );
        expect(() =>
            expandSlices([
                {
                    ...slice('s'),
                    condition: { propertyFilters: [{ propertyId: 'x', valueIds: over }] },
                },
            ]),
        ).toThrow(QueryTooLargeError);
    });
});
