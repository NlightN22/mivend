import { describe, expect, it } from 'vitest';
import { summarizeOrderPrice } from '../../utils/orderPriceSummary';
import { traceByLine } from '../../utils/priceTraceView';
import { trace } from './priceTraceFixtures';

const line = (id: string, quantity = 2) => ({ id, quantity });
// Base 10000 and price 9500 per unit, two units, unless overridden.
const of = (orderLineId: string, over: Parameters<typeof trace>[0] = {}) =>
    trace({ orderLineId, ...over });

describe('summarizeOrderPrice', () => {
    it('adds each line to the step of its winner in integer minor units', () => {
        const traces = traceByLine([
            of('a', { kind: 'setup' }),
            of('b', { kind: 'promo', unitAmount: 1000 }),
            of('c', { kind: 'grant', unitAmount: 1 }),
            of('d', { kind: 'none', unitAmount: 0 }),
        ]);
        const lines = ['a', 'b', 'c', 'd'].map(id => line(id));
        const result = summarizeOrderPrice(lines, traces, 80000 - 1000 - 2000 - 2);
        expect(result).toEqual({
            before: 80000,
            benefits: { 'special-terms': 1000, marketing: 2000, operative: 2 },
            gaps: [],
        });
    });

    it('keeps a markup negative', () => {
        const traces = traceByLine([of('a', { kind: 'setup', unitAmount: -500 })]);
        const result = summarizeOrderPrice([line('a')], traces, 21000);
        expect(result.benefits['special-terms']).toBe(-1000);
    });

    it('is unknown, never a partial sum, when a line has no stored decision', () => {
        const traces = traceByLine([of('a')]);
        const result = summarizeOrderPrice([line('a'), line('b')], traces, 38000);
        expect(result).toEqual({
            before: null,
            benefits: { 'special-terms': null, marketing: null, operative: null },
            gaps: ['missing'],
        });
    });

    it.each([
        ['the quantity changed', { quantity: 3 }, 19000],
        ['the price changed', { matchesCurrentPrice: false }, 19000],
        ['the line carried another price', { captureMismatch: true }, 19000],
        ['the sums do not reach the goods total', {}, 18999],
    ])('is unknown when %s', (_name, over, total) => {
        const result = summarizeOrderPrice([line('a')], traceByLine([of('a', over)]), total);
        expect(result.before).toBeNull();
        expect(result.benefits.operative).toBeNull();
        expect(result.gaps).toEqual(['changed']);
    });

    it('with a manual price knows only the operative discount', () => {
        const traces = traceByLine([of('a', { kind: 'manual' }), of('b', { kind: 'setup' })]);
        const result = summarizeOrderPrice([line('a'), line('b')], traces, 38000);
        expect(result).toEqual({
            before: null,
            benefits: { 'special-terms': null, marketing: null, operative: 1000 },
            gaps: ['manual'],
        });
    });
});
