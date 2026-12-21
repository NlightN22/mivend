import { UserInputError } from '@vendure/core';

// ADR-010: what the terms give. A final discount and a fixed price compete by the resulting price, never stack.
// A markup is a negative percent for named customers, competing like any percent (docs/pricing.md).
export const BENEFIT_TYPES = [
    'additional-discount',
    'final-discount',
    'fixed-price',
    'markup',
    'gift',
    'bundle',
] as const;
export type BenefitType = (typeof BENEFIT_TYPES)[number];

export const DEFAULT_BENEFIT: BenefitType = 'additional-discount';
export const MAX_FIXED_PRODUCTS = 100;
const MAX_MINOR_UNITS = 2_147_483_647;

export interface BenefitInput {
    benefitType?: BenefitType | string | null;
    percent?: number | null;
    // Minor units per unit of the product.
    fixedPrice?: number | null;
    currencyCode?: string | null;
    productIds?: string[] | null;
    facetCode?: string | null;
    facetValueCode?: string | null;
}

export const benefitTypeOf = (input: { benefitType?: string | null }): BenefitType =>
    (input.benefitType as BenefitType | null | undefined) ?? DEFAULT_BENEFIT;

export const PRICE_BENEFITS: BenefitType[] = ['final-discount', 'fixed-price', 'gift', 'bundle'];
export const QUANTITY_BENEFITS: BenefitType[] = ['gift', 'bundle'];

// A benefit counted in the order's quantities (docs/architecture/spm/adr-010-mechanics.md).
export const isQuantityBenefit = (rule: { benefitType?: string | null }): boolean =>
    QUANTITY_BENEFITS.includes(rule.benefitType as BenefitType);

// A rule that sets the price itself instead of competing as a percent of the customer's own price.
export const isPriceBenefit = (rule: { benefitType?: string | null }): boolean =>
    PRICE_BENEFITS.includes(rule.benefitType as BenefitType);

export const isMarkup = (rule: { benefitType?: string | null }): boolean =>
    rule.benefitType === 'markup';

export function assertBenefitPercent(type: string, percent: number): void {
    if (type === 'markup') {
        if (!(percent < 0 && percent >= -100)) {
            throw new UserInputError('The percent of a markup must be below 0 and at least -100');
        }
        return;
    }
    if (!(percent > 0 && percent <= 100)) {
        throw new UserInputError('The percent must be above 0 and at most 100');
    }
}

// Null when the rule cannot price the unit: no list price, or a price in another currency.
export function benefitUnitPrice(
    rule: {
        benefitType?: string | null;
        percent: number;
        fixedPrice?: number | null;
        currencyCode?: string | null;
    },
    listPrice: number | null,
    currencyCode: string,
): number | null {
    if (rule.benefitType === 'fixed-price') {
        const price = rule.fixedPrice ?? null;
        return price !== null && price > 0 && rule.currencyCode === currencyCode ? price : null;
    }
    if (rule.benefitType !== 'final-discount' || listPrice === null) return null;
    return Math.round((listPrice * (100 - rule.percent)) / 100);
}

// Only what is filled is judged, so a draft may stay incomplete; `complete` also asks for what is missing.
export function assertBenefit(
    input: BenefitInput,
    currencyCode: () => string,
    complete: boolean,
): void {
    const type = benefitTypeOf(input);
    if (!BENEFIT_TYPES.includes(type)) throw new UserInputError('Unknown kind of benefit');
    const products = input.productIds ?? [];
    if (type !== 'fixed-price') {
        if (input.fixedPrice != null || input.currencyCode || products.length > 0) {
            throw new UserInputError('A price and products belong to a fixed price only');
        }
        if (complete) assertBenefitPercent(type, Number(input.percent));
        return;
    }
    if (input.percent) throw new UserInputError('A fixed price has no percent');
    const price = input.fixedPrice;
    if (price != null && !(Number.isInteger(price) && price > 0 && price <= MAX_MINOR_UNITS)) {
        throw new UserInputError('The fixed price must be above zero');
    }
    if (input.currencyCode && input.currencyCode !== currencyCode()) {
        throw new UserInputError(`The fixed price is given in ${currencyCode()} only`);
    }
    if (products.length > MAX_FIXED_PRODUCTS) {
        throw new UserInputError(`At most ${MAX_FIXED_PRODUCTS} products per fixed price`);
    }
    if (products.some(id => !/^[1-9][0-9]{0,8}$/.test(String(id)))) {
        throw new UserInputError('A chosen product is unknown');
    }
    if (products.length > 0 && input.facetCode) {
        throw new UserInputError('Choose either products or a product group');
    }
    if (!complete) return;
    if (price == null || !input.currencyCode) {
        throw new UserInputError('A fixed price needs a price and a currency');
    }
    if (products.length === 0 && !(input.facetCode && input.facetValueCode)) {
        throw new UserInputError('A fixed price needs chosen products or a product group');
    }
}
