import { describe, expect, it } from 'vitest';

import { accrualRuleText, goodsText, payoutLimitText } from '../../documents/rebate-annex-values';
import { reportMonthRange } from '../../documents/rebate-report-values';

const TERMS = {
    metric: 'growth',
    settlementInterval: 'year',
    currency: 'EUR',
    limitAmount: 150_000,
    assortment: null,
    growth: { basePeriod: 'year-before', minimumBase: null },
};

describe('annex texts', () => {
    it('words the growth base, the assortment list and the limit', () => {
        expect(accrualRuleText(TERMS, 'en')).toContain('the same interval a year before');
        expect(accrualRuleText(TERMS, 'en')).not.toContain('Minimum base');
        const assortment = {
            ...TERMS,
            metric: 'assortment',
            assortment: {
                target: 1,
                items: [{ kind: 'brand' as const, erpId: 'm1', name: 'Example Brand' }],
            },
        };
        expect(accrualRuleText(assortment, 'ru')).toContain(
            'не менее 1 из 1 позиций: Example Brand',
        );
        expect(payoutLimitText(TERMS, 'en')).toBe('1500.00 EUR');
    });

    it('keeps conjunctions, alternatives and exclusions of the goods apart', () => {
        const condition = { products: [], brands: ['B1'], categories: ['C1'] };
        const scope = {
            include: [condition, { products: ['P1'], brands: [], categories: [] }],
            exclude: [{ products: ['P2'], brands: [], categories: [] }],
            counterparties: null,
        };
        expect(goodsText(scope, 'en')).toBe(
            'brands: B1 and also categories: C1; or products: P1. Except: products: P2',
        );
    });
});

describe('reportMonthRange', () => {
    const range = (month: string, today = '2028-03-01'): unknown =>
        reportMonthRange(month, '2028-01-15', '2028-12-31', today);

    it('takes an ended month that touches the period, leap day included', () => {
        expect(range('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
        expect(range('2028-01')).toEqual({ from: '2028-01-01', to: '2028-01-31' });
    });

    it('refuses a running month, a month outside the period and a malformed one', () => {
        expect(() => range('2028-02', '2028-02-29')).toThrow();
        expect(() => range('2027-12')).toThrow();
        expect(() => range('2028-13')).toThrow();
    });
});
