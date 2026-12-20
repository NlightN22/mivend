import { describe, expect, it, vi } from 'vitest';
import { decidePercent, type PriceRules } from '@mivend/plugin-commercial-policies';

import type { DiscountRule } from '../../discount-rule.entity';
import type { DiscountRuleService } from '../../discount-rule.service';
import { priceWithBenefits } from '../../price-benefit-resolution';
import type { ResolvedPrice } from '../../price-resolution.service';
import {
    PriceTraceCollector,
    toLineTrace,
    type LineTrace,
    type TraceCandidate,
} from '../../price-trace';

const stacking = {
    order: ['special-terms' as const, 'marketing' as const, 'operative' as const],
    policy: { number: '0000000001', version: 1 },
};
const rules = (cap?: number): PriceRules => ({
    priority: null,
    cap: cap === undefined ? null : { percent: cap, policy: { number: '0000000002', version: 3 } },
    stacking,
});

const candidate = (kind: TraceCandidate['kind'], percent: number): TraceCandidate => ({
    kind,
    ruleId: kind,
    ruleVersion: 'v',
    percent,
    applicable: true,
    reason: '',
});

async function price(
    applied: PriceRules,
    fixedPrice?: number,
): Promise<{ result: ResolvedPrice; line: LineTrace }> {
    const trace = new PriceTraceCollector();
    trace.base = { priceTypeCode: 'RETAIL', basePrice: 1000 };
    trace.rules = applied;
    trace.add(candidate('setup', 10));
    trace.add(candidate('ladder', 5));
    const decision = decidePercent({ 'special-terms': 10, operative: 5 }, applied);
    const fixed = {
        erpId: 'fixed',
        benefitType: 'fixed-price',
        percent: 0,
        fixedPrice,
        currencyCode: 'RUB',
    } as unknown as DiscountRule;
    const result = await priceWithBenefits(
        { currencyCode: 'RUB' } as never,
        {
            getPriceBenefits: vi.fn(async () => (fixedPrice ? [fixed] : [])),
        } as unknown as DiscountRuleService,
        async () => null,
        {
            basePrice: 1000,
            decision,
            rules: applied,
            priceTypeCode: 'RETAIL',
            productId: '1',
            facetValues: [],
            counterpartyId: null,
        },
        undefined,
        trace,
    );
    return { result, line: toLineTrace(trace, result.customerPrice)! };
}

describe('stacked price discounts', () => {
    it('applies the steps one after another and shows the price after each', async () => {
        const { result, line } = await price(rules());

        expect(result).toEqual({ customerPrice: 855, compareAtPrice: 1000 });
        expect(line.percent).toBe(14.5);
        expect(line.winner?.ruleId).toBe('setup');
        expect(line.candidates.map(c => [c.reason, c.runningPrice, c.policy])).toEqual([
            ['won', 900, '0000000001 v1'],
            ['won', 855, '0000000001 v1'],
        ]);
    });

    it('bounds the total by the cap and names it on the step that reaches it', async () => {
        const { result, line } = await price(rules(12));

        expect(result.customerPrice).toBe(880);
        expect(line.percent).toBe(12);
        expect(line.candidates.map(c => [c.reason, c.runningPrice])).toEqual([
            ['won', 900],
            ['won-capped', 880],
        ]);
    });

    it('lets a fixed price replace the stacked price only when strictly lower', async () => {
        const same = await price(rules(), 855);
        expect(same.result.customerPrice).toBe(855);
        expect(same.line.percent).toBe(14.5);

        const lower = await price(rules(), 800);
        expect(lower.result.customerPrice).toBe(800);
        expect(lower.line.percent).toBe(20);
        expect(lower.line.winner?.ruleId).toBe('fixed');
        expect(lower.line.candidates.filter(c => c.runningPrice != null)).toEqual([]);
    });

    it('keeps the stack in the trace when the cap leaves a cheaper fixed price nothing to change', async () => {
        const { result, line } = await price(rules(12), 800);

        expect(result.customerPrice).toBe(880);
        expect(line.percent).toBe(12);
        expect(line.candidates.map(c => c.runningPrice)).toEqual([900, 880, undefined]);
    });

    it('leaves markups out and behaves as usual when nothing is positive', () => {
        const mixed = decidePercent({ 'special-terms': -20, marketing: 10, operative: 5 }, rules());
        expect(mixed.percent).toBe(14.5);
        expect(decidePercent({ 'special-terms': -20 }, rules())).toEqual({
            percent: -20,
            step: 'special-terms',
            uncappedPercent: null,
        });
    });
});
