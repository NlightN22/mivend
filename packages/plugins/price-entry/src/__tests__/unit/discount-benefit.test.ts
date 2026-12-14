import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { NO_PRICE_RULES, decidePercent, type PriceRules } from '@mivend/plugin-commercial-policies';

import { fixedPriceApprovalPercent } from '../../benefit-approval-percent';
import { assertBenefit, benefitUnitPrice, type BenefitInput } from '../../discount-benefit';
import type { DiscountRule } from '../../discount-rule.entity';
import type { DiscountRuleService } from '../../discount-rule.service';
import { priceWithBenefits } from '../../price-benefit-resolution';
import { PriceTraceCollector } from '../../price-trace';

const ctx = { currencyCode: 'RUB' } as unknown as RequestContext;

const rule = (over: Partial<DiscountRule>): DiscountRule =>
    ({
        erpId: 'r',
        priceTypeCode: 'RETAIL',
        facetCode: null,
        facetValueCode: null,
        percent: 0,
        benefitType: 'fixed-price',
        fixedPrice: 700,
        currencyCode: 'RUB',
        productIds: null,
        ...over,
    }) as DiscountRule;

async function price(
    rules: DiscountRule[],
    percents: Array<number | null> = [],
    listPrice: number | null = 1500,
    trace?: PriceTraceCollector,
    basePrice = 1000,
    policies: PriceRules = NO_PRICE_RULES,
) {
    const service = { getPriceBenefits: async () => rules } as unknown as DiscountRuleService;
    return priceWithBenefits(
        ctx,
        service,
        async () => listPrice,
        {
            basePrice,
            decision: decidePercent(
                { operative: percents[0] ?? null, 'special-terms': percents[1] ?? null },
                policies,
            ),
            rules: policies,
            priceTypeCode: 'WHOLESALE',
            productId: '1',
            facetValues: [],
            counterpartyId: '1',
        },
        undefined,
        trace,
    );
}

describe('the price under terms that set a price', () => {
    it('charges the fixed price when it is below every other price', async () => {
        expect(await price([rule({})], [10])).toEqual({
            customerPrice: 700,
            compareAtPrice: 1000,
        });
    });

    it('does not go deeper than a published cap and does not undercut a step ranked above it', async () => {
        const policy = { number: '1', version: 1 };
        const capped: PriceRules = { priority: null, cap: { percent: 20, policy } };
        expect(await price([rule({})], [], 1500, undefined, 1000, capped)).toEqual({
            customerPrice: 800,
            compareAtPrice: 1000,
        });
        const ranked: PriceRules = {
            priority: { order: ['special-terms', 'marketing', 'operative'], policy },
            cap: null,
        };
        expect(await price([rule({})], [null, 10], 1500, undefined, 1000, ranked)).toEqual({
            customerPrice: 900,
            compareAtPrice: 1000,
        });
    });

    it('keeps the percent price when it is lower, and never raises a price', async () => {
        expect(await price([rule({})], [40])).toEqual({
            customerPrice: 600,
            compareAtPrice: 1000,
        });
        expect(await price([rule({ fixedPrice: 1200 })])).toEqual({
            customerPrice: 1000,
            compareAtPrice: null,
        });
    });

    it('takes a final discount off the named list, not off the customer price', async () => {
        const final = rule({ benefitType: 'final-discount', percent: 50, fixedPrice: null });
        expect(await price([final], [10])).toEqual({ customerPrice: 750, compareAtPrice: 1000 });
        expect(await price([final], [30])).toEqual({ customerPrice: 700, compareAtPrice: 1000 });
        expect((await price([final], [], null)).customerPrice).toBe(1000);
    });

    it('takes the lowest of several', async () => {
        expect((await price([rule({ fixedPrice: 800 }), rule({})])).customerPrice).toBe(700);
    });

    it('ignores a fixed price in another currency', async () => {
        expect((await price([rule({ currencyCode: 'USD' })])).customerPrice).toBe(1000);
    });

    it('lets a fixed price below a marked-up price apply without showing a discount', async () => {
        expect(await price([rule({ fixedPrice: 1050 })], [-10])).toEqual({
            customerPrice: 1050,
            compareAtPrice: null,
        });
    });

    it('rounds the final discount in minor units', () => {
        expect(benefitUnitPrice({ benefitType: 'final-discount', percent: 15 }, 999, 'RUB')).toBe(
            849,
        );
    });

    it('names the winner in the trace and never a benefit that changed nothing', async () => {
        const trace = new PriceTraceCollector();
        await price([rule({ erpId: 'wins' })], [], 1500, trace);
        expect(trace.settle()).toMatchObject({ ruleId: 'wins', percent: 30 });

        const beaten = new PriceTraceCollector();
        beaten.add({
            kind: 'ladder',
            ruleId: 'pct',
            ruleVersion: 'v',
            percent: 30,
            applicable: true,
            reason: '',
        });
        await price([rule({ erpId: 'equal' })], [30], 1500, beaten);
        expect(beaten.settle()?.ruleId).toBe('pct');

        const higher = new PriceTraceCollector();
        await price([rule({ erpId: 'higher', fixedPrice: 1200 })], [], 1500, higher);
        expect(higher.settle()).toBeNull();
    });
});

describe('what a filing may say', () => {
    const fixed: BenefitInput = {
        benefitType: 'fixed-price',
        fixedPrice: 100,
        currencyCode: 'RUB',
        productIds: ['1'],
    };
    const check =
        (input: BenefitInput, complete = true) =>
        () =>
            assertBenefit(input, () => 'RUB', complete);

    it('accepts each kind', () => {
        expect(check({ percent: 5 })).not.toThrow();
        expect(check({ benefitType: 'final-discount', percent: 100 })).not.toThrow();
        expect(check(fixed)).not.toThrow();
        expect(check({ benefitType: 'markup', percent: -100 })).not.toThrow();
        expect(
            check({ ...fixed, productIds: null, facetCode: 'brand', facetValueCode: 'a' }),
        ).not.toThrow();
        expect(check({ benefitType: 'fixed-price' }, false)).not.toThrow();
    });

    it.each<[string, BenefitInput]>([
        ['an unknown kind', { benefitType: 'free', percent: 5 }],
        ['a price on a percent', { percent: 5, fixedPrice: 1 }],
        ['products on a percent', { percent: 5, productIds: ['1'] }],
        ['no percent', { benefitType: 'final-discount' }],
        ['a negative percent on a discount', { percent: -5 }],
        ['a positive markup', { benefitType: 'markup', percent: 5 }],
        ['a markup below -100', { benefitType: 'markup', percent: -101 }],
        ['a price on a markup', { benefitType: 'markup', percent: -5, fixedPrice: 1 }],
        ['a percent on a fixed price', { ...fixed, percent: 5 }],
        ['a zero price', { ...fixed, fixedPrice: 0 }],
        ['a negative price', { ...fixed, fixedPrice: -1 }],
        ['a fraction of a minor unit', { ...fixed, fixedPrice: 1.5 }],
        ['a price past int4', { ...fixed, fixedPrice: 2_147_483_648 }],
        ['another currency', { ...fixed, currencyCode: 'USD' }],
        ['no currency', { ...fixed, currencyCode: null }],
        ['no products and no group', { ...fixed, productIds: [] }],
        ['a facet without a value', { ...fixed, productIds: [], facetCode: 'brand' }],
        ['both products and a group', { ...fixed, facetCode: 'brand', facetValueCode: 'a' }],
        ['a typed code as a product', { ...fixed, productIds: ["1'; DROP TABLE x"] }],
        ['too many products', { ...fixed, productIds: Array.from({ length: 101 }, () => '1') }],
    ])('refuses %s', (_name, input) => {
        expect(check(input)).toThrow();
    });

    it('gives the approvers the largest discount of a fixed price, rounded up', () => {
        expect(fixedPriceApprovalPercent(700, [1000, 900, 0])).toBe(30);
        expect(fixedPriceApprovalPercent(1, [3])).toBe(66.67);
        expect(() => fixedPriceApprovalPercent(700, [])).toThrow(/price list/);
        expect(fixedPriceApprovalPercent(1100, [1000, 500])).toBe(-10);
        expect(() => fixedPriceApprovalPercent(700, [700, 500])).toThrow(
            'specialTerms.FIXED_PRICE_EQUALS_LIST',
        );
        expect(() => fixedPriceApprovalPercent(2001, [1000])).toThrow(
            'specialTerms.FIXED_PRICE_TOO_HIGH',
        );
    });
});
