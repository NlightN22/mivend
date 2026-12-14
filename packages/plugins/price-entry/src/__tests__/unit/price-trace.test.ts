import { describe, expect, it } from 'vitest';

import {
    MAX_TRACE_CANDIDATES,
    PriceTraceCollector,
    toLineTrace,
    type TraceCandidate,
} from '../../price-trace';

const candidate = (overrides: Partial<TraceCandidate> = {}): TraceCandidate => ({
    kind: 'ladder',
    ruleId: 'r',
    ruleVersion: 'v',
    percent: 5,
    applicable: true,
    reason: '',
    ...overrides,
});

describe('PriceTraceCollector', () => {
    it('names the highest applicable percent the winner and every other applicable one lower-percent', () => {
        const trace = new PriceTraceCollector();
        trace.add(candidate({ ruleId: 'a', percent: 5 }));
        trace.add(candidate({ ruleId: 'b', percent: 12, kind: 'promo' }));
        trace.add(
            candidate({ ruleId: 'c', percent: 30, applicable: false, reason: 'grant-scope' }),
        );

        expect(trace.settle()?.ruleId).toBe('b');
        expect(trace.candidates.map(c => c.reason)).toEqual([
            'lower-percent',
            'won',
            'grant-scope',
        ]);
    });

    it('picks the largest benefit inside each step and marks the step winners', () => {
        const trace = new PriceTraceCollector();
        trace.add(candidate({ ruleId: 'l5', percent: 5 }));
        trace.add(candidate({ ruleId: 'p10', percent: 10, kind: 'promo' }));
        trace.add(candidate({ ruleId: 'l10', percent: 10 }));
        trace.add(candidate({ ruleId: 's3', percent: 3, kind: 'setup' }));

        expect(trace.settle()?.ruleId).toBe('p10');
        const byId = Object.fromEntries(trace.candidates.map(c => [c.ruleId, c]));
        expect(byId.l5).toMatchObject({ step: 'operative', stepWinner: false });
        expect(byId.l10).toMatchObject({
            step: 'operative',
            stepWinner: true,
            reason: 'lower-percent',
        });
        expect(byId.p10).toMatchObject({ step: 'marketing', stepWinner: true, reason: 'won' });
        expect(byId.s3).toMatchObject({ step: 'special-terms', stepWinner: true });
    });

    it('settles exactly like the global maximum on a tie across steps', () => {
        const trace = new PriceTraceCollector();
        trace.add(candidate({ ruleId: 'l5', percent: 5 }));
        trace.add(candidate({ ruleId: 'p10', percent: 10, kind: 'promo' }));
        trace.add(candidate({ ruleId: 'l10', percent: 10 }));
        const globalFirstMax = trace.candidates.find(c => c.percent === 10);
        expect(trace.settle()).toBe(globalFirstMax);
    });

    it('lets the first of two equal percents win, like the price does', () => {
        const trace = new PriceTraceCollector();
        trace.add(candidate({ ruleId: 'a' }));
        trace.add(candidate({ ruleId: 'b' }));
        expect(trace.settle()?.ruleId).toBe('a');
    });

    it('has no winner when nothing applies, and a markup competes by percent like any rule', () => {
        const none = new PriceTraceCollector();
        none.add(candidate({ applicable: false, reason: 'threshold-not-reached' }));
        expect(none.settle()).toBeNull();

        const markup = new PriceTraceCollector();
        markup.add(candidate({ ruleId: 'm', percent: -4 }));
        expect(markup.settle()?.ruleId).toBe('m');
    });

    it('keeps a bounded number of candidates per outcome and says it dropped some', () => {
        const trace = new PriceTraceCollector();
        for (let i = 0; i < MAX_TRACE_CANDIDATES + 5; i++) {
            trace.add(candidate({ ruleId: `n${i}`, applicable: false, reason: 'x' }));
        }
        trace.add(candidate({ ruleId: 'winner' }));
        expect(trace.candidates).toHaveLength(MAX_TRACE_CANDIDATES + 1);
        expect(trace.truncated).toBe(true);
        expect(trace.settle()?.ruleId).toBe('winner');
    });
});

describe('toLineTrace', () => {
    it('carries the base, the winner and the final price', () => {
        const trace = new PriceTraceCollector();
        trace.base = { priceTypeCode: 'price-type-wholesale', basePrice: 1000 };
        trace.add(candidate({ percent: 10 }));
        expect(toLineTrace(trace, 900)).toMatchObject({
            priceTypeCode: 'price-type-wholesale',
            basePrice: 1000,
            percent: 10,
            customerPrice: 900,
            winner: { ruleId: 'r' },
        });
    });

    it('is null for a line with no base price or no price', () => {
        expect(toLineTrace(new PriceTraceCollector(), 900)).toBeNull();
        const trace = new PriceTraceCollector();
        trace.base = { priceTypeCode: 'p', basePrice: 1 };
        expect(toLineTrace(trace, null)).toBeNull();
    });
});

describe('PriceTraceCollector with commercial policies', () => {
    const policy = { number: '0000000007', version: 2 };

    it('records the applied percent and the policy that cut the winner', () => {
        const trace = new PriceTraceCollector();
        trace.base = { priceTypeCode: 'RETAIL', basePrice: 1000 };
        trace.rules = { priority: null, cap: { percent: 8, policy } };
        trace.add(candidate({ percent: 20 }));

        const line = toLineTrace(trace, 920);

        expect(line?.percent).toBe(8);
        expect(line?.winner).toMatchObject({
            percent: 20,
            cappedPercent: 8,
            reason: 'won-capped',
            policy: '0000000007 v2',
        });
    });

    it('explains a larger discount that lost by priority', () => {
        const trace = new PriceTraceCollector();
        trace.rules = {
            priority: { order: ['marketing', 'operative', 'special-terms'], policy },
            cap: null,
        };
        trace.add(candidate({ ruleId: 'ladder', percent: 20 }));
        trace.add(candidate({ ruleId: 'promo', percent: 5, kind: 'promo' }));

        expect(trace.settle()?.ruleId).toBe('promo');
        expect(trace.candidates.map(c => c.reason)).toEqual(['lower-priority', 'won']);
    });
});
