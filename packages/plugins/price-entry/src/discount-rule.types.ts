import type { BenefitType } from './discount-benefit';

export interface DiscountRuleInput {
    erpId: string;
    priceTypeCode: string;
    facetCode: string | null;
    facetValueCode: string | null;
    percent: number;
    validFrom: Date;
    validTo: Date;
    minWeightKg: number | null;
    minAmount: number | null;
    benefitType?: BenefitType;
    fixedPrice?: number | null;
    currencyCode?: string | null;
    productIds?: string[] | null;
    parentRuleId?: number | null;
    triggerProductErpId?: string | null;
    triggerQuantity?: number | null;
    giftProductErpId?: string | null;
    giftQuantity?: number | null;
}

export interface VariantFacetValue {
    facetCode: string;
    valueCode: string;
}

export interface DiscountTierVM {
    percent: number;
    minWeightKg: number | null;
    minAmount: number | null;
    // Not in the GraphQL DiscountTier shape; kept so PriceResolutionService can map a tier to its facet
    // value without a second query.
    facetCode: string;
    facetValueCode: string;
}
