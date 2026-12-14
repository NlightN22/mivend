import { adminApi } from './client';
import {
    PartnerProductGapsDocument,
    TerritoryProductOverlapsDocument,
    type PartnerProductGapListOptions,
    type PartnerProductGapsQuery,
    type TerritoryProductOverlapListOptions,
    type TerritoryProductOverlapsQuery,
} from './generated/graphql';

export type PartnerGap = PartnerProductGapsQuery['partnerProductGaps']['items'][number];
export type TerritoryOverlap =
    TerritoryProductOverlapsQuery['territoryProductOverlaps']['items'][number];

export const GAP_SORT_FIELDS = ['partnerName', 'uncovered'];
export const OVERLAP_SORT_FIELDS = ['territoryName', 'products', 'partners'];

export async function fetchPartnerGaps(
    options: PartnerProductGapListOptions,
): Promise<{ items: PartnerGap[]; totalItems: number }> {
    return (await adminApi(PartnerProductGapsDocument, { options })).partnerProductGaps;
}

export async function fetchTerritoryOverlaps(
    options: TerritoryProductOverlapListOptions,
): Promise<{ items: TerritoryOverlap[]; totalItems: number }> {
    return (await adminApi(TerritoryProductOverlapsDocument, { options })).territoryProductOverlaps;
}
