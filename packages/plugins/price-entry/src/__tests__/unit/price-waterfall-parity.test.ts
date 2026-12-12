import { describe, expect, it } from 'vitest';

import { priceAfterBestPercent } from '../../price-after-percent';
import {
    PriceTraceCollector,
    type TraceCandidate,
    type TraceKind,
    toLineTrace,
} from '../../price-trace';

const KINDS: TraceKind[] = ['ladder', 'grant', 'promo', 'setup'];

// Deterministic generator: the same sequence on every run.
function lcg(seed: number): () => number {
    let state = seed;
    return () => {
        state = (state * 1664525 + 1013904223) % 4294967296;
        return state / 4294967296;
    };
}

describe('waterfall settlement keeps every price the single maximum gave', () => {
    it('gives the same price and the same first-of-equal winner for 2000 random candidate sets', () => {
        const next = lcg(481);
        for (let i = 0; i < 2000; i++) {
            const trace = new PriceTraceCollector();
            const percents: number[] = [];
            const count = 1 + Math.floor(next() * 7);
            for (let n = 0; n < count; n++) {
                const applicable = next() < 0.75;
                const percent = Math.round((next() * 40 - 5) * 2) / 2;
                const candidate: TraceCandidate = {
                    kind: KINDS[Math.floor(next() * KINDS.length)],
                    ruleId: `r${n}`,
                    ruleVersion: 'v',
                    percent,
                    applicable,
                    reason: '',
                };
                trace.add(candidate);
                if (applicable) percents.push(percent);
            }
            const base = 1000 + Math.floor(next() * 90000);
            const expected = priceAfterBestPercent(base, percents.length ? percents : [null]);

            trace.base = { priceTypeCode: 'price-type-wholesale', basePrice: base };
            const winner = trace.candidates.find(
                c => c.applicable && c.percent === Math.max(...percents),
            );
            const line = toLineTrace(trace, expected.customerPrice);

            expect(line?.winner ?? null).toBe(winner ?? null);
            expect(line?.percent ?? null).toBe(winner?.percent ?? null);
            expect(
                winner === undefined ? base : Math.round(base * (1 - winner.percent / 100)),
            ).toBe(expected.customerPrice);
        }
    });
});
