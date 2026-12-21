import { describe, expect, it } from 'vitest';
import type { RebateProgress } from '../../api/rebate';
import { rebateProgressView } from '../../utils/rebateView';

const SCALE = [
    { threshold: 0, ratePercent: 1 },
    { threshold: 1_000_000, ratePercent: 2 },
    { threshold: 5_000_000, ratePercent: 3 },
];

const progress = (over: Partial<RebateProgress>): RebateProgress => ({
    ratePercent: 2,
    currentStep: 1,
    nextStep: 2,
    nextThreshold: 5_000_000,
    nextRatePercent: 3,
    missingToNext: 2_000_000,
    goalPercent: null,
    volumeKg: null,
    unweighedAmount: null,
    factBase: 3_000_000,
    dataDate: '2026-12-13T00:00:00Z',
    commitment: null,
    assortment: null,
    growth: null,
    ...over,
});

describe('rebateProgressView', () => {
    it('measures the bar from the reached step to the next one', () => {
        const v = rebateProgressView(progress({}), SCALE);
        expect(v.stepLabel).toEqual({ current: 2, total: 3 });
        expect(v.barPercent).toBe(50);
        expect(v.next).toEqual({ threshold: 5_000_000, ratePercent: 3, missing: 2_000_000 });
    });

    it('starts from zero before the first step and clamps the bar', () => {
        const before = rebateProgressView(
            progress({
                currentStep: null,
                factBase: 500_000,
                nextThreshold: 1_000_000,
                nextRatePercent: 2,
                missingToNext: 500_000,
            }),
            SCALE.slice(1),
        );
        expect(before.stepLabel.current).toBeNull();
        expect(before.barPercent).toBe(50);
        const over = rebateProgressView(progress({ factBase: 9_000_000 }), SCALE);
        expect(over.barPercent).toBe(100);
    });

    it('has no bar and no next step on the top step', () => {
        const v = rebateProgressView(
            progress({
                currentStep: 2,
                nextStep: null,
                nextThreshold: null,
                nextRatePercent: null,
                missingToNext: null,
            }),
            SCALE,
        );
        expect(v.next).toBeNull();
        expect(v.barPercent).toBeNull();
    });
});
