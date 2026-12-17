import { adminApi } from './client';
import {
    PartnerTerritoryConflictsPageDocument,
    type PartnerTerritoryConflictsPageQuery,
} from './generated/graphql';

export type PartnerTerritoryConflictRow =
    PartnerTerritoryConflictsPageQuery['partnerTerritoryConflicts']['items'][number];

export async function fetchPartnerTerritoryConflicts(
    _filter: Record<string, unknown>,
    take: number,
    skip: number,
): Promise<PartnerTerritoryConflictsPageQuery['partnerTerritoryConflicts']> {
    return (await adminApi(PartnerTerritoryConflictsPageDocument, { take, skip }))
        .partnerTerritoryConflicts;
}
