import { ID } from '@vendure/common/lib/shared-types';
import type { LadderScale } from '@mivend/plugin-rebate';

import type { CommitmentLevel } from 'shared';

import type { BenefitType } from './discount-benefit';

import { DiscountGrantScopeType } from './discount-grant.entity';
import { EXPIRING_SOON_DAYS } from './discount-registry.service';
import type { DocumentTemplateRef } from './document-template-values';
import type { GrantFloorLine } from './grant-floor-scan';
import type { BundleMechanic, GiftMechanic } from './quantity-mechanic';

// Returns only materialized DiscountGrant rows, never pending or rejected approval requests.
// So there is no pending/rejected state to filter by (unlike DiscountRegistryFilterStatus).
export type DiscountGrantFilterStatus = 'active' | 'expiring-soon' | 'expired';

export interface DiscountGrantForCustomer {
    id: ID;
    number: string;
    createdAt: Date;
    facetValueCode: string | null;
    percent: number;
    benefitType: BenefitType;
    fixedPrice: number | null;
    currencyCode: string | null;
    validTo: Date;
    scopeType: DiscountGrantScopeType;
    // Computed server-side so the client never re-derives it with its own clock.
    // Browser time can disagree with the SQL status filter, mismatching the active filter chip.
    status: DiscountGrantFilterStatus;
}

export interface DiscountGrantsForCounterpartyOptions {
    take?: number;
    skip?: number;
    // Substring match against the grant's own number (DiscountGrant.number).
    search?: string;
    status?: DiscountGrantFilterStatus;
    // Set by the resolver from PriceTypeAccessService; never a client argument.
    allowedPriceTypeCodes?: string[];
}

// Mirrors findAllPaginated's SQL status logic; keep EXPIRING_SOON_DAYS shared.
// Pass the same `now` as the SQL filter; a default Date.now() can flip the status between them.
export function computeGrantStatus(
    validTo: Date,
    now: Date = new Date(),
): DiscountGrantFilterStatus {
    if (validTo.getTime() < now.getTime()) return 'expired';
    const soon = now.getTime() + EXPIRING_SOON_DAYS * 24 * 60 * 60 * 1000;
    if (validTo.getTime() < soon) return 'expiring-soon';
    return 'active';
}

// A grant is hidden when its rule belongs to a price type the viewer cannot see.
export const RULE_PRICE_TYPE_ALLOWED_SQL = `(grant.discountRuleId IN (
    SELECT dr.id::varchar FROM discount_rule dr
    WHERE dr."priceTypeCode" IS NULL OR dr."priceTypeCode" IN (:...allowedPriceTypeCodes)))`;

// What the terms say happens when the commitment is missed: a stored note, nothing runs on it (#491).
export const COMMITMENT_MISS_ACTIONS = [
    'do_not_renew',
    'stop',
    'recalculate',
    'target_only',
] as const;
export type CommitmentMissAction = (typeof COMMITMENT_MISS_ACTIONS)[number];

export interface DiscountGrantInput {
    priceTypeCode: string;
    // Every price type the document applies to, `priceTypeCode` first; absent or one value is the single-type document.
    priceTypeCodes?: string[] | null;
    facetCode?: string | null;
    facetValueCode?: string | null;
    // 0 for a fixed price.
    percent: number;
    benefitType?: BenefitType | null;
    fixedPrice?: number | null;
    currencyCode?: string | null;
    productIds?: string[] | null;
    validFrom: string;
    validTo: string;
    minWeightKg?: number | null;
    minAmount?: number | null;
    // Threshold steps of a marketing activity; `percent` is then the top step's.
    ladder?: LadderScale | null;
    // The mechanic of a gift or bundle (benefitType gift | bundle); product ids are local.
    gift?: GiftMechanic | null;
    bundle?: BundleMechanic | null;
    justification: string;
    // Links a renewal to the DiscountRule it extends — the approver sees the full renewal
    // chain via this field, per docs/ai/manager-portal-concept.md §4.1.1.
    supersedesDiscountRuleId?: string | null;
    // Omitted/empty means company-wide (scopeType 'all'); otherwise scopeType 'customer'.
    // All scoped counterparties share the same validTo.
    counterpartyIds?: string[] | null;
    // The partner chosen in the form; every named counterparty must belong to it.
    partnerId?: string | null;
    title?: string | null;
    allowsBelowFloor?: boolean;
    // Who pays, in percent; information only (#529).
    fundingOwnPercent?: number | null;
    fundingSupplierPercent?: number | null;
    contractCommitmentId?: string | null;
    commitmentExceptionReason?: string | null;
    commitmentMissAction?: CommitmentMissAction | null;
    // Required when special terms are sent; the caps and the approval route follow it.
    commitmentLevel?: CommitmentLevel | null;
    templateUuid?: string | null;
    // Set by the server from templateUuid, never by a client.
    template?: DocumentTemplateRef | null;
}

export interface DiscountGrantPayload extends DiscountGrantInput {
    requestedByJustification: string;
    // The positions under the floor at filing time; what the floor approvals are asked about.
    floorLines?: GrantFloorLine[];
    // For terms that set a price: the largest discount they give from the named price list, which the approvers are shown.
    approvalPercent?: number;
}

// What a saved, unfinished request holds: every field may still be missing.
export type DiscountGrantDraftInput = {
    [K in keyof DiscountGrantInput]?: DiscountGrantInput[K] | null;
};

export interface DiscountGrantRequestResult {
    id: string;
    number: string;
    status: string;
}
