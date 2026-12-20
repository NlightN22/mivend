import { describe, expect, it } from 'vitest';

import { baseOverlapsInterval, basePeriodOf } from '../../rebate-base-period';
import {
    effectiveBase,
    growthIssues,
    growthPercentOf,
    growthProgress,
    growthScale,
    growthThreshold,
    type GrowthBaseFigure,
    type GrowthTerms,
} from '../../rebate-growth';
import { accrualDelta } from '../../rebate-scale';
import { measureRebate, type MeasuredDocument, type RebateMeasure } from '../../rebate-measure';
import type { RebateFactPort } from '../../rebate-fact-source';

const terms = (patch: Partial<GrowthTerms> = {}): GrowthTerms => ({
    basePeriod: 'year-before',
    minimumBase: null,
    ...patch,
});
const SCALE = [
    { threshold: 10, ratePercent: 2 },
    { threshold: 20, ratePercent: 4 },
];
const GOAL_LINK = '77777777-7777-4777-8777-777777777777';
const draft = (patch: Record<string, unknown> = {}): Parameters<typeof growthIssues>[0] => ({
    metric: 'growth',
    scale: SCALE,
    growth: terms(),
    goalAmount: null,
    goalPartnerCommitmentUuid: null,
    ...patch,
});
const figure = (effective: number): GrowthBaseFigure => ({
    base: effective,
    minimumBase: null,
    effective,
    baseFrom: '2026-01-01',
    baseTo: '2026-03-31',
    basePeriod: 'year-before',
    dataDate: '2027-04-01T00:00:00.000Z',
    source: 'sales-analytics',
});

describe('basePeriodOf', () => {
    it.each([
        ['previous', '2027-04-01', '2027-06-30', '2027-01-01', '2027-03-31'],
        ['previous', '2027-03-10', '2027-03-19', '2027-02-28', '2027-03-09'],
        ['year-before', '2027-04-01', '2027-06-30', '2026-04-01', '2026-06-30'],
        ['year-before', '2029-02-01', '2029-02-28', '2028-02-01', '2028-02-29'],
    ])('%s of %s..%s is %s..%s', (kind, from, to, baseFrom, baseTo) => {
        expect(basePeriodOf(kind, from, to)).toEqual({ from: baseFrom, to: baseTo });
    });

    it('refuses a year-before base for an interval longer than a year', () => {
        expect(baseOverlapsInterval('year-before', '2027-01-01', '2028-12-31', 'end')).toBe(true);
        expect(baseOverlapsInterval('year-before', '2027-01-01', '2027-12-31', 'end')).toBe(false);
        expect(baseOverlapsInterval('previous', '2027-01-01', '2028-12-31', 'end')).toBe(false);
    });
});

describe('growthIssues', () => {
    it('accepts valid terms', () => {
        expect(growthIssues(draft())).toEqual([]);
        expect(growthIssues(draft({ growth: terms({ minimumBase: 5000 }) }))).toEqual([]);
    });

    it('refuses missing terms, a money goal, a bad source and a bad minimum', () => {
        expect(growthIssues(draft({ growth: null }))).toEqual(['GROWTH_TERMS_MISSING']);
        expect(growthIssues(draft({ goalAmount: 10 }))).toEqual(['GOAL_NOT_APPLICABLE']);
        expect(growthIssues(draft({ goalPartnerCommitmentUuid: GOAL_LINK }))).toEqual([
            'GOAL_NOT_APPLICABLE',
        ]);
        expect(growthIssues(draft({ growth: terms({ basePeriod: 'last-week' }) }))).toEqual([
            'BASE_PERIOD_KIND_INVALID',
        ]);
        expect(growthIssues(draft({ growth: terms({ minimumBase: 0 }) }))).toEqual([
            'MINIMUM_BASE_INVALID',
        ]);
    });

    it('needs growth steps above zero percent and terms only for the metric', () => {
        const flat = [{ threshold: 0, ratePercent: 1 }];
        expect(growthIssues(draft({ scale: flat }))).toEqual(['GROWTH_SCALE_INVALID']);
        expect(growthIssues(draft({ metric: 'turnover' }))).toEqual(['GROWTH_NOT_APPLICABLE']);
        expect(growthIssues(draft({ metric: 'turnover', growth: null }))).toEqual([]);
    });
});

describe('growth formula', () => {
    it('uses the larger of the read base and the agreed minimum', () => {
        expect(effectiveBase(0, null)).toBe(0);
        expect(effectiveBase(-5, null)).toBe(0);
        expect(effectiveBase(0, 50_000)).toBe(50_000);
        expect(effectiveBase(80_000, 50_000)).toBe(80_000);
    });

    it('turns a growth step into the turnover it needs, rounded up to a unit', () => {
        expect(growthThreshold(100_000, 10)).toBe(110_000);
        expect(growthThreshold(101, 10)).toBe(112);
    });

    it('pays the rate of the highest growth step on the whole turnover of the interval', () => {
        const scale = growthScale(SCALE, 100_000);
        const pay = (turnover: number): number =>
            accrualDelta(scale, turnover, 0, null, 'whole-turnover').cumulative;
        expect(pay(109_999)).toBe(0);
        expect(pay(110_000)).toBe(2200);
        expect(pay(119_999)).toBe(2399);
        expect(pay(130_000)).toBe(5200);
    });

    it('reports growth percent with two decimals, negative for a fall', () => {
        expect(growthPercentOf(130_000, 100_000)).toBe(30);
        expect(growthPercentOf(112_345, 100_000)).toBe(12.34);
        expect(growthPercentOf(90_000, 100_000)).toBe(-10);
    });

    it('shows no base before it is fixed and no base when there is nothing to grow from', () => {
        expect(growthProgress(null, 1000)).toEqual({
            state: 'unknown',
            base: null,
            growthPercent: null,
        });
        expect(growthProgress(figure(0), 1000)).toMatchObject({
            state: 'no-base',
            growthPercent: null,
        });
        expect(growthProgress(figure(1000), 1500)).toMatchObject({
            state: 'fixed',
            growthPercent: 50,
        });
    });
});

describe('measureRebate of a growth document', () => {
    const facts = {
        turnover: async () => ({ amount: 130_000, dataDate: new Date('2027-04-01T00:00:00Z') }),
    } as unknown as RebateFactPort;
    const document = (growthBase?: GrowthBaseFigure | null): MeasuredDocument => ({
        partnerUuid: 'p',
        currency: 'RUB',
        metric: 'growth',
        scale: SCALE,
        growth: terms(),
        growthBase,
    });
    const owner = { kind: 'agreement', uuid: 'a' } as const;
    const measure = (base?: GrowthBaseFigure | null): Promise<RebateMeasure | null> =>
        measureRebate(
            { ...facts } as RebateFactPort,
            {} as never,
            document(base),
            '2027-01-01',
            '2027-03-31',
            owner,
        );

    it('pays nothing while the base is not known, even though the turnover is', async () => {
        const fact = await measure(undefined);
        expect(fact?.scale).toEqual([]);
        expect(fact?.amount).toBe(130_000);
        expect(fact?.growth?.state).toBe('unknown');
    });

    it('pays nothing over a zero base and pays on the money scale over a fixed one', async () => {
        expect((await measure(figure(0)))?.scale).toEqual([]);
        expect((await measure(figure(100_000)))?.scale).toEqual([
            { threshold: 110_000, ratePercent: 2 },
            { threshold: 120_000, ratePercent: 4 },
        ]);
    });
});
