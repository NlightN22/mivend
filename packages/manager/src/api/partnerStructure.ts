import { adminApi } from './client';
import {
    MergePartnersDocument,
    MovePartnerCounterpartyDocument,
    PartnerLogActorsDocument,
    PartnerStructureLogDocument,
    PartnerTaxIdOverlapsDocument,
    ResolvePartnerReviewDocument,
    SplitPartnerDocument,
    type PartnerStructureLogQuery,
    type PartnerTaxIdOverlapsQuery,
} from './generated/graphql';

export type StructureLogEntry = PartnerStructureLogQuery['partnerStructureLog']['items'][number];
export type TaxIdOverlap = PartnerTaxIdOverlapsQuery['partnerTaxIdOverlaps']['items'][number];
export type StructureKind = 'move' | 'split' | 'merge' | 'resolve';

export const REVIEW_REASONS = ['oversized'] as const;

export const reviewReasonKey = (code: string): string =>
    (REVIEW_REASONS as readonly string[]).includes(code)
        ? `partners.review.reasons.${code}`
        : 'partners.review.reasons.unknown';

const OPERATIONS = [
    'move',
    'split',
    'merge',
    'review-resolve',
    'credit-init',
    'credit-change',
    'populate',
    'populate-rollback',
    'close-inactive',
];

export const operationKey = (operation: string): string =>
    OPERATIONS.includes(operation)
        ? `partners.structure.operations.${operation}`
        : 'partners.structure.operations.unknown';

export const STRUCTURE_ERRORS: Record<string, string> = {
    PARTNER_REASON_REQUIRED: 'partners.errors.reasonRequired',
    PARTNER_SAME_PARTNER: 'partners.errors.samePartner',
    PARTNER_RETIRED: 'partners.errors.partnerRetired',
    PARTNER_STRUCTURE_CHANGED: 'partners.errors.structureChanged',
    PARTNER_COUNTERPARTIES_REQUIRED: 'partners.errors.counterpartiesRequired',
    PARTNER_NOT_IN_REVIEW: 'partners.errors.notInReview',
    PARTNER_TOO_LARGE: 'partners.errors.tooLarge',
};

export async function fetchStructureLog(
    partnerId: string,
    take: number,
    skip: number,
): Promise<PartnerStructureLogQuery['partnerStructureLog']> {
    return (await adminApi(PartnerStructureLogDocument, { partnerId, take, skip }))
        .partnerStructureLog;
}

export async function fetchActorNames(ids: string[]): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    const { administrators } = await adminApi(PartnerLogActorsDocument, { ids });
    return new Map(administrators.items.map(a => [a.id, `${a.firstName} ${a.lastName}`.trim()]));
}

export async function movePartnerCounterparty(
    counterpartyId: string,
    toPartnerId: string,
    reason: string,
): Promise<void> {
    await adminApi(MovePartnerCounterpartyDocument, { counterpartyId, toPartnerId, reason });
}

export async function splitPartner(
    partnerId: string,
    counterpartyIds: string[],
    newName: string,
    reason: string,
): Promise<string> {
    return (await adminApi(SplitPartnerDocument, { partnerId, counterpartyIds, newName, reason }))
        .splitPartner.id;
}

export async function mergePartners(
    sourcePartnerId: string,
    targetPartnerId: string,
    reason: string,
): Promise<void> {
    await adminApi(MergePartnersDocument, { sourcePartnerId, targetPartnerId, reason });
}

export async function resolvePartnerReview(partnerId: string, reason: string): Promise<void> {
    await adminApi(ResolvePartnerReviewDocument, { partnerId, reason });
}

export async function fetchTaxIdOverlaps(
    take: number,
    skip: number,
): Promise<PartnerTaxIdOverlapsQuery['partnerTaxIdOverlaps']> {
    return (await adminApi(PartnerTaxIdOverlapsDocument, { take, skip })).partnerTaxIdOverlaps;
}
