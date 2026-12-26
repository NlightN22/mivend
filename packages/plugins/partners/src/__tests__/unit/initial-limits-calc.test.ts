import { describe, expect, it } from 'vitest';

import {
    proposeInitialLimit,
    rollUpPartner,
    initialTerm,
} from '../../initial-limits/initial-limits-calc';

const RUB = (n: number): bigint => BigInt(Math.round(n * 100));

describe('initial limit proposal', () => {
    it('takes the larger of the average check +10% and a sixth of monthly turnover, up to whole thousands', () => {
        // turnover 6 months 60k in 3 documents: average check 20k +10% = 22k; monthly 10k / 6 = 1.7k
        const p = proposeInitialLimit({
            turnover6mMinor: RUB(60_000),
            saleDocuments6m: 3,
            paymentCycleDays: null,
        });
        expect(p.averageCheckMinor).toBe(RUB(20_000));
        expect(p.amountMinor).toBe(RUB(22_000));
        expect(p.mode).toBe('auto');
    });

    it('uses a sixth of the monthly turnover when many small documents make the check small', () => {
        // 180k in 180 documents: check 1k +10% = 1.1k; monthly 30k / 6 = 5k
        const p = proposeInitialLimit({
            turnover6mMinor: RUB(180_000),
            saleDocuments6m: 180,
            paymentCycleDays: null,
        });
        expect(p.amountMinor).toBe(RUB(5_000));
    });

    it('rounds up to the next thousand', () => {
        const p = proposeInitialLimit({
            turnover6mMinor: RUB(30_300),
            saleDocuments6m: 3,
            paymentCycleDays: null,
        });
        expect(p.amountMinor).toBe(RUB(12_000));
    });

    it('marks a monthly turnover of 200k and above as manual, below as auto', () => {
        const at = proposeInitialLimit({
            turnover6mMinor: RUB(1_200_000),
            saleDocuments6m: 9,
            paymentCycleDays: null,
        });
        const below = proposeInitialLimit({
            turnover6mMinor: RUB(1_199_994),
            saleDocuments6m: 9,
            paymentCycleDays: null,
        });
        expect(at.mode).toBe('manual');
        expect(below.mode).toBe('auto');
    });

    it('proposes nothing without turnover or documents', () => {
        for (const activity of [
            { turnover6mMinor: 0n, saleDocuments6m: 0, paymentCycleDays: null },
            { turnover6mMinor: RUB(5_000), saleDocuments6m: 0, paymentCycleDays: null },
            { turnover6mMinor: -RUB(5_000), saleDocuments6m: 2, paymentCycleDays: null },
        ]) {
            const p = proposeInitialLimit(activity);
            expect(p.mode).toBe('no-history');
            expect(p.amountMinor).toBe(0n);
        }
    });
});

describe('initial term', () => {
    it('is the placeholder without a cycle and never above five days with one', () => {
        expect(initialTerm(null)).toEqual({ days: 3, source: 'placeholder' });
        expect(initialTerm(0)).toEqual({ days: 3, source: 'placeholder' });
        expect(initialTerm(2.2)).toEqual({ days: 3, source: 'payment-cycle' });
        expect(initialTerm(21)).toEqual({ days: 5, source: 'payment-cycle' });
    });
});

describe('partner roll-up', () => {
    it('sums the counterparties and takes the longest term, skipping those without a proposal', () => {
        const a = proposeInitialLimit({
            turnover6mMinor: RUB(60_000),
            saleDocuments6m: 3,
            paymentCycleDays: 4,
        });
        const b = proposeInitialLimit({
            turnover6mMinor: RUB(30_000),
            saleDocuments6m: 3,
            paymentCycleDays: null,
        });
        const none = proposeInitialLimit({
            turnover6mMinor: 0n,
            saleDocuments6m: 0,
            paymentCycleDays: 5,
        });
        expect(rollUpPartner([a, b, none])).toEqual({
            amountMinor: a.amountMinor + b.amountMinor,
            termDays: 4,
        });
        expect(rollUpPartner([none])).toEqual({ amountMinor: 0n, termDays: null });
    });
});
