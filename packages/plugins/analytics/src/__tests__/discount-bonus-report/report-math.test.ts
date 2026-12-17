import { describe, expect, it } from 'vitest';

import { ReportCache } from '../../discount-bonus-report/report-cache';
import { addMoney, percentOf } from '../../discount-bonus-report/report-decimal';
import { rawFigures, regroup, totalOf } from '../../discount-bonus-report/report-rows';
import type { GrossProfitRow } from '../../gross-profit/gross-profit.types';

const row = (over: Partial<GrossProfitRow>): GrossProfitRow => ({
    periodStart: null,
    dimensionId: 'a',
    currency: '643',
    revenueNet: '100.00',
    coveredRevenueNet: null,
    cost: null,
    grossProfit: null,
    retroBonus: '5.00',
    coveredRetroBonus: null,
    grossProfitBeforeRetroBonus: null,
    discount: null,
    discountLinesUnknown: 0,
    coverage: { linesTotal: 0, linesWithCost: 0, linesEstimated: 0 },
    ...over,
});

describe('percentOf', () => {
    it('rounds half up to two digits', () => {
        expect(percentOf('1.00', '3.00')).toBe('33.33');
        expect(percentOf('2.00', '3.00')).toBe('66.67');
        expect(percentOf('5.00', '100.00')).toBe('5.00');
    });

    it('has no share when the revenue is not above zero', () => {
        expect(percentOf('5.00', '0.00')).toBeNull();
        expect(percentOf('5.00', '-10.00')).toBeNull();
    });

    it('adds exact decimals including negatives', () => {
        expect(addMoney('0.10', '0.20')).toBe('0.30');
        expect(addMoney('1.00', '-2.50')).toBe('-1.50');
    });
});

describe('rawFigures', () => {
    it('counts rows without a retro bonus as other currency and never adds them', () => {
        const { byId, otherCurrencyRows } = rawFigures(
            [row({}), row({ currency: 'USD', retroBonus: null, revenueNet: '999.00' })],
            false,
        );
        expect(otherCurrencyRows).toBe(1);
        expect(byId.get('a')).toEqual({ revenueNet: '100.00', retroBonus: '5.00', discount: null });
    });

    it('keeps discounts null when no discount figures exist, never zero', () => {
        expect(totalOf(rawFigures([row({})], false).byId)?.discount).toBeNull();
        expect(totalOf(rawFigures([row({})], false).byId)?.discountShare).toBeNull();
    });

    it('adds discount figures and its share of the list revenue', () => {
        const total = totalOf(rawFigures([row({ discount: '10.00' })], true).byId);
        expect(total).toMatchObject({
            discount: '10.00',
            discountShare: '9.09',
            retroBonusShare: '5.00',
        });
    });

    it('rolls counterparties up into one partner and one not-specified group', () => {
        const raw = rawFigures(
            [row({ dimensionId: 'a' }), row({ dimensionId: 'b' }), row({ dimensionId: 'c' })],
            false,
        );
        const grouped = regroup(raw.byId, id => (id === 'c' ? '' : 'p1'));
        expect(grouped.get('p1')).toMatchObject({ revenueNet: '200.00', retroBonus: '10.00' });
        expect(grouped.get('')).toMatchObject({ revenueNet: '100.00' });
        expect(totalOf(grouped)?.revenueNet).toBe('300.00');
    });
});

describe('ReportCache', () => {
    it('serves a hit inside the ttl and reloads after it', async () => {
        let now = 0;
        const cache = new ReportCache<number>(1000, () => now);
        let loads = 0;
        const load = async (): Promise<number> => ++loads;
        expect(await cache.through('k', load)).toBe(1);
        now = 999;
        expect(await cache.through('k', load)).toBe(1);
        now = 1000;
        expect(await cache.through('k', load)).toBe(2);
    });
});
