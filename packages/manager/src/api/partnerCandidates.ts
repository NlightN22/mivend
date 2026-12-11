import { adminApi } from './client';
import {
    CounterpartySitesDocument,
    PartnerCandidatesDocument,
    type PartnerCandidatesQuery,
} from './generated/graphql';
import type { PartnerSiteItem } from './partnerSites';

export type PartnerCandidate = PartnerCandidatesQuery['partnerCandidates'][number];

export async function searchPartnerCandidates(search: string): Promise<PartnerCandidate[]> {
    return (await adminApi(PartnerCandidatesDocument, { search })).partnerCandidates;
}

export async function fetchPartnerCandidate(
    counterpartyId: string,
): Promise<PartnerCandidate | null> {
    return (
        (await adminApi(PartnerCandidatesDocument, { counterpartyId })).partnerCandidates[0] ?? null
    );
}

export async function fetchCounterpartySites(counterpartyId: string): Promise<PartnerSiteItem[]> {
    return (await adminApi(CounterpartySitesDocument, { counterpartyId })).counterpartySites;
}
