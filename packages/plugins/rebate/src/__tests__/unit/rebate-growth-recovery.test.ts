import { describe, expect, it } from 'vitest';

import type { GrowthBaseFigure } from '../../rebate-growth';
import { RebateGrowthBaseService } from '../../rebate-growth-base.service';
import { growthDue } from '../../rebate-growth-recovery';
import { RebatePlugin } from '../../rebate.plugin';
import { RebateRecoveryService } from '../../rebate-recovery.service';

const scale = [
    { threshold: 10, ratePercent: 2 },
    { threshold: 20, ratePercent: 4 },
];
const figure = (effective: number, minimumBase: number | null = null): GrowthBaseFigure => ({
    base: effective,
    minimumBase,
    effective,
    baseFrom: '2026-01-01',
    baseTo: '2026-03-31',
    basePeriod: 'year-before',
    dataDate: '2027-04-01T00:00:00.000Z',
    source: 'sales-analytics',
});

describe('growthDue', () => {
    it('pays the rate of the highest step reached on the whole turnover without returns', () => {
        expect(growthDue(scale, figure(100_000), 130_000)?.cumulative).toBe(5200);
        expect(growthDue(scale, figure(100_000), 115_000)).toMatchObject({
            ratePercent: 2,
            cumulative: 2300,
        });
    });

    it('is worth nothing when the returns drop growth below the first step', () => {
        expect(growthDue(scale, figure(100_000), 109_999)?.cumulative).toBe(0);
        expect(growthDue(scale, figure(100_000), 110_000)?.cumulative).toBe(2200);
    });

    it('judges against the fixed effective base, which holds the minimum base', () => {
        expect(growthDue(scale, figure(50_000, 50_000), 54_999)?.cumulative).toBe(0);
        expect(growthDue(scale, figure(50_000, 50_000), 60_000)?.ratePercent).toBe(4);
    });

    it('cannot judge a base that is not above zero', () => {
        expect(growthDue(scale, figure(0), 130_000)).toBeNull();
    });
});

describe('recovery wiring', () => {
    it('is built with the growth base service, which the plugin provides', () => {
        const params: unknown[] = Reflect.getMetadata('design:paramtypes', RebateRecoveryService);
        expect(params).toContain(RebateGrowthBaseService);
        const providers: unknown[] = Reflect.getMetadata('providers', RebatePlugin);
        expect(providers).toEqual(
            expect.arrayContaining([RebateGrowthBaseService, RebateRecoveryService]),
        );
    });
});
