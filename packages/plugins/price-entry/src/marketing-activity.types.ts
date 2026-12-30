import type { ID } from '@vendure/common/lib/shared-types';
import type { LadderScale } from '@mivend/plugin-rebate';

import type { BundleMechanic, GiftMechanic } from './quantity-mechanic';
import type { DocumentTemplateRef } from './document-template-values';
import type {
    MarketingActivityFilter,
    MarketingActivitySort,
} from './marketing-activity-list-query';

export interface MarketingActivityListOptions {
    take?: number;
    skip?: number;
    search?: string;
    status?: string;
    filter?: MarketingActivityFilter;
    sort?: MarketingActivitySort;
    ownership?: string;
}

export interface MarketingMechanicInput {
    // Required except for a gift, bundle or fixed price on chosen products.
    facetCode?: string | null;
    facetValueCode?: string | null;
    // Exactly one of percent, ladder, gift, bundle and fixed price.
    percent?: number | null;
    ladder?: LadderScale | null;
    gift?: GiftMechanic | null;
    bundle?: BundleMechanic | null;
    // Minor units per unit for the chosen products or the product group.
    fixedPrice?: number | null;
    productIds?: ID[] | null;
}

export interface CreateMarketingActivityInput extends MarketingMechanicInput {
    title: string;
    goal?: string | null;
    budget?: number | null;
    targetSales?: number | null;
    priceTypeCode: string;
    // Further price types of the same activity (`priceTypeCode` stays the first); absent means that one only.
    priceTypeCodes?: string[] | null;
    // Further mechanics of the same activity; each is its own approval and takes the activity's period, parties and budget.
    extraMechanics?: MarketingMechanicInput[] | null;
    periodFrom: string;
    periodTo: string;
    counterpartyIds?: ID[] | null;
    // The partner chosen in the form; every named counterparty must belong to it.
    partnerId?: ID | null;
    justification: string;
    // For named customers only: the same commitment link or exception reason as special terms.
    contractCommitmentId?: ID | null;
    commitmentExceptionReason?: string | null;
    templateUuid?: string | null;
    // Who pays, in percent; information only (#529).
    fundingOwnPercent?: number | null;
    fundingSupplierPercent?: number | null;
    // The scope tree; declared in the schema by the applicability scope plugin.
    applicability?: unknown;
}

export interface MarketingMechanicEntryView {
    registryEntryId: ID;
    number: string;
    status: string;
    kind: string;
    percent: number;
    fixedPrice: number | null;
    fixedPriceProductIds: string[] | null;
    facetCode: string | null;
    productGroup: string | null;
    gift: GiftMechanic | null;
    bundle: BundleMechanic | null;
}

export interface MarketingRebateProgramView {
    uuid: string;
    number: string;
    status: string;
    periodFrom: string;
    periodTo: string;
}

export interface MarketingActivityView {
    id: ID;
    uuid: string;
    number: string;
    createdAt: Date;
    title: string;
    goal: string | null;
    budget: number | null;
    targetSales: number | null;
    fundingOwnPercent: number | null;
    fundingSupplierPercent: number | null;
    kind: string;
    status: string;
    // The discount was actually granted; a registry 'expired' can also mean approved too late.
    applied: boolean;
    stoppedAt: Date | null;
    stopReason: string | null;
    stoppedByName: string | null;
    periodFrom: Date;
    periodTo: Date;
    scope: string;
    percent: number;
    ladder: LadderScale | null;
    gift: GiftMechanic | null;
    bundle: BundleMechanic | null;
    fixedPrice: number | null;
    fixedPriceProductIds: string[] | null;
    facetCode: string | null;
    productGroup: string | null;
    priceTypeCode: string;
    counterpartyIds: string[] | null;
    partnerNames?: string | null;
    justification: string | null;
    publishedToClient: boolean;
    createdBy: string;
    registryEntryId: ID;
    grantRequestNumber: string;
    template: DocumentTemplateRef | null;
    mechanicEntries: MarketingMechanicEntryView[];
    rebateProgram: MarketingRebateProgramView | null;
}
