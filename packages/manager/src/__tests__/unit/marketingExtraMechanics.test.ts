import { describe, expect, it } from 'vitest';
import { emptyExtra, extraInput, extraValid } from '../../utils/marketingExtraMechanics';

const grouped = { facetCode: 'brand', facetValueCode: 'brand-a' };

describe('further mechanics of a marketing activity', () => {
    it('needs a percent in range and a product group for a percent mechanic', () => {
        expect(extraValid(emptyExtra())).toBe(false);
        expect(extraValid({ ...emptyExtra(), ...grouped, percent: '0' })).toBe(false);
        expect(extraValid({ ...emptyExtra(), ...grouped, percent: '101' })).toBe(false);
        const ok = { ...emptyExtra(), ...grouped, percent: '7' };
        expect(extraValid(ok)).toBe(true);
        expect(extraInput(ok)).toEqual({ ...grouped, percent: 7 });
    });

    it('takes a fixed price on chosen products or on a group, never on nothing', () => {
        const base = { ...emptyExtra(), benefitType: 'fixed-price', fixedPrice: '120.50' };
        expect(extraValid(base)).toBe(false);
        const products = { ...base, productIds: ['1', '2'] };
        expect(extraValid(products)).toBe(true);
        expect(extraInput(products)).toEqual({ fixedPrice: 12050, productIds: ['1', '2'] });
        const group = { ...base, ...grouped };
        expect(extraValid(group)).toBe(true);
        expect(extraInput(group)).toEqual({ ...grouped, fixedPrice: 12050 });
        expect(extraValid({ ...products, fixedPrice: '0' })).toBe(false);
    });

    it('sends a gift or a bundle as its own object, without a product group', () => {
        const gift = {
            ...emptyExtra(),
            benefitType: 'gift',
            gift: {
                triggerProductId: '1',
                triggerQuantity: '10',
                giftProductId: '2',
                giftQuantity: '1',
            },
        };
        expect(extraValid(gift)).toBe(true);
        expect(Object.keys(extraInput(gift))).toEqual(['gift']);
        expect(extraValid({ ...emptyExtra(), benefitType: 'bundle' })).toBe(false);
    });
});
