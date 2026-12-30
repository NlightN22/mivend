import type { DiscountRegistryEntry } from './discount-registry-entry.entity';
import type { SelectQueryBuilder } from 'typeorm';
import type { ID } from '@vendure/common/lib/shared-types';
import type { CommitmentLevel } from 'shared';
import type { LadderScale } from '@mivend/plugin-rebate';
import type { BenefitType } from './discount-benefit';
import type { CommitmentMissAction } from './discount-grant.types';
import type { DocumentTemplateRef } from './document-template-values';

import type { DiscountRegistryFilter, DiscountRegistrySort } from './discount-registry-list-query';

export type DiscountRegistryFilterStatus =
    | 'active'
    | 'expiring-soon'
    | 'expired'
    | 'stopped'
    | 'pending'
    | 'rejected';

export interface DiscountRegistryListOptions {
    take?: number;
    skip?: number;
    search?: string;
    ownership?: string;
    excludeMarketing?: boolean;
    priceTypeCode?: string;
    counterpartyId?: string;
    // Set by the resolver from PriceTypeAccessService and the session; never client arguments.
    allowedPriceTypeCodes?: string[];
    viewerAdministratorId?: string | null;
    status?: DiscountRegistryFilterStatus;
    filter?: DiscountRegistryFilter;
    sort?: DiscountRegistrySort;
    // The search then never matches a customer's name.
    hideClientNames?: boolean;
    // Set by the resolver only: rights-dependent conditions on top of the filter.
    narrow?: (qb: SelectQueryBuilder<DiscountRegistryEntry>) => Promise<void>;
}

export interface DiscountRegistryEntryInput {
    grantRequestId?: ID | null;
    ruleErpId?: string | null;
    number?: string;
    status?: 'draft' | 'pending';
    priceTypeCode: string | null;
    facetCode: string | null;
    facetValueCode: string | null;
    percent: number | null;
    ladder?: LadderScale | null;
    benefitType?: BenefitType;
    fixedPrice?: number | null;
    currencyCode?: string | null;
    productIds?: string[] | null;
    validFrom: Date | null;
    validTo: Date | null;
    justification: string | null;
    counterpartyIds: string[] | null;
    // Kept on a draft that names no counterparty yet.
    partnerId?: string | null;
    title?: string | null;
    contractCommitmentId?: number | null;
    contractNumber?: string | null;
    commitmentNumber?: string | null;
    commitmentExceptionReason?: string | null;
    commitmentMissAction?: CommitmentMissAction | null;
    commitmentLevel?: CommitmentLevel | null;
    allowsBelowFloor?: boolean;
    fundingOwnPercent?: number | null;
    fundingSupplierPercent?: number | null;
    template?: DocumentTemplateRef | null;
    initiator?: { administratorId: string; name: string } | null;
}

export interface DiscountRuleForRegistry {
    id: ID;
    // Promo-type rules have no priceTypeCode (see DiscountRule.priceTypeCode's own comment) —
    // upsertFromRule coerces to the registry entry's own non-null column.
    priceTypeCode: string | null;
    facetCode: string | null;
    facetValueCode: string | null;
    percent: number;
    validFrom: Date;
    validTo: Date;
}
