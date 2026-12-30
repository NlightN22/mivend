import type { QuantityPayload } from './grant-quantity-facts';
import type { RebateRefFact } from '../floor-breakdown';
import type { GrantBenefitFacts } from './grant-benefit-note';

export interface FactsRow {
    uuid: string;
    version: number;
    number: string;
    status: string;
    contractCommitmentId: number | null;
    ruleErpId: string;
    initiatorErpId: string;
    payload: {
        percent: number;
        approvalPercent?: number;
        validFrom: string;
        facetCode?: string | null;
        benefitType?: string;
        priceTypeCode: string;
        fixedPrice?: number | null;
        currencyCode?: string | null;
        productIds?: string[] | null;
        facetValueCode?: string | null;
        validTo: string;
        justification: string;
        commitmentMissAction?: string | null;
        commitmentLevel?: string | null;
        fundingOwnPercent?: number | null;
        fundingSupplierPercent?: number | null;
        ladder?: GrantBenefitFacts['ladder'];
        gift?: QuantityPayload['gift'];
        bundle?: QuantityPayload['bundle'];
        counterpartyIds: string[] | null;
        supersedesDiscountRuleId: string | null;
        floorLines?: FloorLine[];
    };
}

export interface FloorLine {
    variantId: string;
    referencePrice: number;
    unitPrice: number;
    floorPrice: number | null;
    purchasePrice: number | null;
    rebateReserve?: number;
    rebateRefs?: RebateRefFact[];
    reason: 'below-floor' | 'no-floor';
}
