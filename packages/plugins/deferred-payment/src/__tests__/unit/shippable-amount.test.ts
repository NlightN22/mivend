import { describe, expect, it } from 'vitest';

import {
    type ShippableLine,
    lineAvailable,
    shippableLineKopecks,
    shippableOrderKopecks,
} from '../../shippable-amount';

const line = (quantity: number, totalWithTax: number, available: number): ShippableLine => ({
    quantity,
    totalWithTax,
    available,
});

describe('shippableLineKopecks', () => {
    it('is the whole line when stock covers it, never above it', () => {
        expect(shippableLineKopecks(line(4, 1000, 4))).toBe(1000);
        expect(shippableLineKopecks(line(4, 1000, 50))).toBe(1000);
    });

    it('scales a partially short line by the covered share', () => {
        expect(shippableLineKopecks(line(4, 1000, 1))).toBe(250);
    });

    it('is zero for zero, negative or missing stock', () => {
        expect(shippableLineKopecks(line(4, 1000, 0))).toBe(0);
        expect(shippableLineKopecks(line(4, 1000, -3))).toBe(0);
    });

    it('rounds to whole kopecks within the ordered total', () => {
        expect(shippableLineKopecks(line(3, 1000, 1))).toBe(333);
        expect(shippableLineKopecks(line(3, 1000, 2))).toBe(667);
    });

    it('is zero for an empty line or a non-positive total', () => {
        expect(shippableLineKopecks(line(0, 1000, 5))).toBe(0);
        expect(shippableLineKopecks(line(2, -500, 2))).toBe(0);
    });
});

describe('shippableOrderKopecks', () => {
    it('sums the lines and keeps shipping whole while something ships', () => {
        expect(shippableOrderKopecks([line(4, 1000, 1), line(1, 500, 1)], 200)).toBe(950);
    });

    it('equals the ordered total when everything is covered', () => {
        expect(shippableOrderKopecks([line(2, 700, 2), line(1, 300, 9)], 100)).toBe(1100);
    });

    it('is zero for no lines or nothing shippable, shipping included', () => {
        expect(shippableOrderKopecks([], 500)).toBe(0);
        expect(shippableOrderKopecks([line(2, 700, 0)], 500)).toBe(0);
    });
});

describe('lineAvailable', () => {
    const free = (entries: Array<[string, number]>): Map<string, number> => new Map(entries);

    it('takes the best single location, not the sum', () => {
        expect(
            lineAvailable(
                free([
                    ['a', 3],
                    ['b', 5],
                ]),
                [],
            ),
        ).toBe(5);
    });

    it('counts the line own active hold as available to it', () => {
        expect(lineAvailable(free([['a', 0]]), [{ stockLocationId: 'a', quantity: 4 }])).toBe(4);
        expect(lineAvailable(free([['a', 2]]), [{ stockLocationId: 'a', quantity: 4 }])).toBe(6);
    });

    it('is zero with no stock rows and no hold', () => {
        expect(lineAvailable(new Map(), [])).toBe(0);
    });

    it('counts a hold at a location that has no stock row', () => {
        expect(lineAvailable(new Map(), [{ stockLocationId: 'c', quantity: 2 }])).toBe(2);
    });
});
