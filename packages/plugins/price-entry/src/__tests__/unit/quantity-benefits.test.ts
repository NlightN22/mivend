import { describe, expect, it } from 'vitest';
import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { NO_PRICE_RULES, decidePercent } from '@mivend/plugin-commercial-policies';

import type { DiscountRule } from '../../discount-rule.entity';
import type { DiscountRuleService } from '../../discount-rule.service';
import { documentRuleErpId } from '../../ladder-rules';
import { priceWithBenefits } from '../../price-benefit-resolution';
import { concernsLine, quantityMiss, quantityUnitPrice } from '../../quantity-benefits';
import { validateQuantityMechanic } from '../../quantity-mechanic';
import { quantityRules } from '../../quantity-rules';

const ctx = { currencyCode: 'RUB' } as unknown as RequestContext;

const gift = (over: Partial<DiscountRule> = {}): DiscountRule =>
    ({
        erpId: 'portal-g',
        benefitType: 'gift',
        percent: 100,
        triggerProductErpId: 'X',
        triggerQuantity: 10,
        giftProductErpId: 'Y',
        giftQuantity: 2,
        ...over,
    }) as DiscountRule;

const part = (n: number, erp: string, qty: number, percent = 10): DiscountRule =>
    ({
        erpId: n === 1 ? 'portal-b' : `portal-b:part-${n}`,
        benefitType: 'bundle',
        percent,
        triggerProductErpId: erp,
        triggerQuantity: qty,
    }) as DiscountRule;

const at = (erp: string, quantities: Record<string, number>, lineQuantity = 5) => ({
    productErpId: erp,
    lineQuantity,
    quantities: new Map(Object.entries(quantities)),
});

describe('gift arithmetic', () => {
    it('makes the free units free over the line, rounded in the shop favour', () => {
        const c = at('Y', { X: 10, Y: 5 }, 5);
        expect(quantityUnitPrice(gift(), c, 1000, 1000)).toBe(600);
        expect(quantityUnitPrice(gift(), at('Y', { X: 10, Y: 3 }, 3), 1000, 1000)).toBe(334);
    });

    it('gives only what the line holds and what the order has', () => {
        expect(quantityUnitPrice(gift(), at('Y', { X: 10, Y: 1 }, 1), 1000, 1000)).toBe(0);
        expect(quantityUnitPrice(gift(), at('Y', { X: 10, Y: 1 }, 5), 1000, 1000)).toBe(800);
        expect(quantityUnitPrice(gift(), at('Y', { X: 10, Y: 0 }, 5), 1000, 1000)).toBeNull();
    });

    it('takes the free units off the price already reduced by the decided percent', () => {
        expect(quantityUnitPrice(gift(), at('Y', { X: 10, Y: 4 }, 4), 1000, 900)).toBe(450);
    });

    it('reports the trigger shortage and which line it concerns', () => {
        const g = gift();
        expect(quantityMiss(g, [g], at('Y', { X: 9 }))).toEqual({ have: 9, need: 10 });
        expect(quantityMiss(g, [g], at('Y', { X: 10 }))).toBeNull();
        expect(concernsLine(g, at('Y', {}))).toBe(true);
        expect(concernsLine(g, at('X', {}))).toBe(false);
    });
});

describe('bundle', () => {
    const parts = [part(1, 'A', 2), part(2, 'B', 3)];

    it('applies only when every part has its minimum', () => {
        expect(quantityMiss(parts[0], parts, at('A', { A: 2, B: 2 }))).toEqual({
            have: 2,
            need: 3,
        });
        expect(quantityMiss(parts[0], parts, at('A', { A: 2 }))).toEqual({ have: 0, need: 3 });
        expect(quantityMiss(parts[0], parts, at('A', { A: 2, B: 3 }))).toBeNull();
    });

    it('prices a part line by the percent off the base price', () => {
        expect(quantityUnitPrice(parts[1], at('B', { A: 2, B: 3 }), 1000, 1000)).toBe(900);
    });

    it('keeps the parts of one document together', () => {
        expect(documentRuleErpId('portal-b:part-2')).toBe('portal-b');
    });
});

describe('rules written on approval', () => {
    const erp = new Map([
        ['1', 'A'],
        ['2', 'B'],
    ]);
    it('writes one rule per part, the first with the document id', () => {
        const rules = quantityRules(
            'portal-b',
            {
                percent: 7,
                parts: [
                    { productId: '1', quantity: 2 },
                    { productId: '2', quantity: 1 },
                ],
            },
            erp,
        );
        expect(rules.map(r => [r.erpId, r.triggerProductErpId, r.percent])).toEqual([
            ['portal-b', 'A', 7],
            ['portal-b:part-2', 'B', 7],
        ]);
    });
    it('writes a gift as one rule at 100 percent', () => {
        const [r] = quantityRules(
            'portal-g',
            { triggerProductId: '1', triggerQuantity: 3, giftProductId: '2', giftQuantity: 1 },
            erp,
        );
        expect(r).toMatchObject({
            percent: 100,
            triggerProductErpId: 'A',
            giftProductErpId: 'B',
            giftQuantity: 1,
        });
    });
});

describe('validation', () => {
    const g = { triggerProductId: '1', triggerQuantity: 1, giftProductId: '2', giftQuantity: 1 };
    it('accepts a gift and a bundle and reads a gift as 100 percent', () => {
        expect(validateQuantityMechanic({ gift: g })).toEqual({ kind: 'gift', percent: 100 });
        const bundle = {
            percent: 5,
            parts: [
                { productId: '1', quantity: 1 },
                { productId: '2', quantity: 2 },
            ],
        };
        expect(validateQuantityMechanic({ bundle })).toEqual({ kind: 'bundle', percent: 5 });
        expect(validateQuantityMechanic({ percent: 5 })).toBeNull();
    });
    it('refuses a mix, a short or repeated bundle and bad quantities', () => {
        expect(() => validateQuantityMechanic({ gift: g, percent: 5 })).toThrow(UserInputError);
        expect(() => validateQuantityMechanic({ gift: { ...g, giftQuantity: 0 } })).toThrow(
            /giftQuantity/,
        );
        const one = { productId: '1', quantity: 1 };
        expect(() => validateQuantityMechanic({ bundle: { percent: 5, parts: [one] } })).toThrow(
            /parts/,
        );
        expect(() =>
            validateQuantityMechanic({ bundle: { percent: 5, parts: [one, one] } }),
        ).toThrow(/duplicate/);
    });
});

describe('through the price resolution of a line', () => {
    async function price(
        rules: DiscountRule[],
        erp: string,
        quantities: Record<string, number>,
        lineQuantity: number,
    ) {
        const service = { getPriceBenefits: async () => rules } as unknown as DiscountRuleService;
        return priceWithBenefits(ctx, service, async () => null, {
            basePrice: 1000,
            decision: decidePercent({ operative: null }, NO_PRICE_RULES),
            rules: NO_PRICE_RULES,
            priceTypeCode: 'W',
            productId: '1',
            facetValues: [],
            counterpartyId: null,
            quantity: at(erp, quantities, lineQuantity),
        });
    }
    it('lowers the gift line and leaves a line without a benefit alone', async () => {
        expect((await price([gift()], 'Y', { X: 10, Y: 4 }, 4)).customerPrice).toBe(500);
        expect((await price([], 'Y', { X: 10, Y: 4 }, 4)).customerPrice).toBe(1000);
    });
});
