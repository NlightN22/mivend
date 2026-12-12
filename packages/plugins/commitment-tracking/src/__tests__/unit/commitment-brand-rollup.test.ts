import { describe, expect, it } from 'vitest';

import { rollUpBrands, type BrandCommitmentRow } from '../../commitment-brand-rollup';

const row = (over: Partial<BrandCommitmentRow>): BrandCommitmentRow => ({
    scope: 'brand',
    brandManufacturerId: 'brand-a',
    brandName: 'Brand A',
    productCategoryId: null,
    kind: 'amount',
    currency: 'RUB',
    target: '1000.000',
    consumed: '400.000',
    state: 'ON_TRACK',
    unreachable: false,
    ratio: '0.9',
    evaluatedAt: new Date('2026-03-01T00:00:00Z'),
    ...over,
});

describe('rollUpBrands', () => {
    it('sums the contracts of one brand and keeps the worst state and lowest ratio', () => {
        const [out] = rollUpBrands([
            row({}),
            row({ target: '500.000', consumed: '100.000', state: 'CRITICAL', ratio: '0.3' }),
        ]);
        expect(out).toMatchObject({
            target: '1500.000',
            consumed: '500.000',
            remaining: '1000.000',
            worstState: 'CRITICAL',
            worstRatio: '0.3',
            commitments: 2,
        });
        expect(out.counts).toMatchObject({ onTrack: 1, critical: 1 });
    });

    it('does not let an overshoot of one commitment hide the gap of another', () => {
        const [out] = rollUpBrands([
            row({ consumed: '1500.000' }),
            row({ target: '500.000', consumed: '100.000' }),
        ]);
        expect(out.remaining).toBe('400.000');
    });

    it('keeps brands, scopes, kinds and currencies apart', () => {
        const out = rollUpBrands([
            row({}),
            row({ brandManufacturerId: 'brand-b', brandName: 'Brand B' }),
            row({ scope: 'contract', brandManufacturerId: null, brandName: null }),
            row({ currency: 'EUR' }),
            row({ kind: 'volume' }),
        ]);
        expect(out).toHaveLength(5);
    });

    it('reads a missing fact as unknown, never as on track', () => {
        const [out] = rollUpBrands([
            row({ consumed: null, state: null, ratio: null, evaluatedAt: null }),
        ]);
        expect(out).toMatchObject({
            worstState: 'UNKNOWN',
            consumed: '0.000',
            remaining: '1000.000',
        });
        expect(out.worstRatio).toBeNull();
        expect(out.evaluatedAt).toBeNull();
    });

    it('counts unreachable only for judged commitments and takes the oldest evaluation', () => {
        const [out] = rollUpBrands([
            row({ state: 'BEHIND', unreachable: true }),
            row({
                state: 'UNAVAILABLE',
                unreachable: true,
                evaluatedAt: new Date('2026-02-01T00:00:00Z'),
            }),
        ]);
        expect(out.counts).toMatchObject({ behind: 1, unknown: 1, unreachable: 1 });
        expect(out.evaluatedAt).toEqual(new Date('2026-02-01T00:00:00Z'));
    });

    it('gives an empty list for no commitments', () => {
        expect(rollUpBrands([])).toEqual([]);
    });
});
