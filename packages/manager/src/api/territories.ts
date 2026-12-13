import { adminApi } from './client';
import type { ChangeJournalEntry } from './changeJournal';
import {
    AddTerritoryPartnersDocument,
    CreateTerritoryDocument,
    SetTerritoryAssigneeDocument,
    CloseTerritoryDocument,
    DeleteTerritoryDocument,
    RenameTerritoryDocument,
    SetTerritoryHeadDocument,
    TerritoryAssigneeCandidatesDocument,
    TerritoryAssigneeHistoryDocument,
    TerritoryCardDocument,
    TerritoryFilterPeopleDocument,
    TerritoryHeadCandidatesDocument,
    TerritoryJournalDocument,
    TerritoryPartnerMembersPageDocument,
    PartnerTerritoryMembershipsDocument,
    type ChangeJournalFilter,
    type CreateTerritoryInput,
    type TerritoryAssigneeHistoryQuery,
    type TerritoryCardQuery,
    type TerritoryPartnerMembersPageQuery,
    type PartnerTerritoryMembershipsQuery,
} from './generated/graphql';

export type TerritoryCardData = NonNullable<TerritoryCardQuery['territory']>;
export type TerritoryMemberItem =
    TerritoryPartnerMembersPageQuery['territoryPartnerMembers']['items'][number];
export type PartnerMembershipItem =
    PartnerTerritoryMembershipsQuery['partnerTerritoryMembers']['items'][number];
export type TerritoryAssigneeItem = TerritoryAssigneeHistoryQuery['territoryAssignees'][number];

export const TERRITORY_STATUSES = ['active', 'closed'] as const;

export const TERRITORY_STATUS_VARIANT = { active: 'success', closed: 'neutral' } as const;

// The server stores `active`/`inactive`; the portal shows the second as "closed".
export const territoryStatusKey = (status: string): 'active' | 'closed' =>
    status === 'active' ? 'active' : 'closed';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export const isIsoDay = (value: string): boolean => ISO_DAY.test(value);

export async function fetchTerritory(id: string): Promise<TerritoryCardData | null> {
    return (await adminApi(TerritoryCardDocument, { id })).territory ?? null;
}

export async function fetchTerritoryMembers(
    territoryId: string,
    options: { take: number; skip: number; includeClosed: boolean; search?: string },
): Promise<{ items: TerritoryMemberItem[]; totalItems: number }> {
    return (await adminApi(TerritoryPartnerMembersPageDocument, { territoryId, options }))
        .territoryPartnerMembers;
}

export async function fetchPartnerMemberships(
    partnerId: string,
    take: number,
): Promise<{ items: PartnerMembershipItem[]; totalItems: number }> {
    return (await adminApi(PartnerTerritoryMembershipsDocument, { partnerId, options: { take } }))
        .partnerTerritoryMembers;
}

// Entries of the territory, its members and its assignees; needs ReadChangeJournal.
export async function fetchTerritoryJournal(
    territoryId: string,
    page: { skip: number; take: number },
    filter?: ChangeJournalFilter,
): Promise<{ items: ChangeJournalEntry[]; totalItems: number }> {
    return (await adminApi(TerritoryJournalDocument, { territoryId, filter, ...page }))
        .territoryJournal;
}

export async function fetchTerritoryAssignees(
    territoryId: string,
): Promise<TerritoryAssigneeItem[]> {
    return (await adminApi(TerritoryAssigneeHistoryDocument, { territoryId })).territoryAssignees;
}

export async function fetchAssigneeCandidates(): Promise<Array<{ value: string; label: string }>> {
    const data = await adminApi(TerritoryAssigneeCandidatesDocument);
    return data.territoryAssigneeCandidates.map(c => ({ value: c.id, label: c.name }));
}

export async function fetchHeadCandidates(): Promise<Array<{ value: string; label: string }>> {
    const data = await adminApi(TerritoryHeadCandidatesDocument);
    return data.territoryHeadCandidates.map(c => ({ value: c.id, label: c.name }));
}

export async function fetchTerritoryFilterPeople(): Promise<
    Record<'heads' | 'assignees', Array<{ value: string; label: string }>>
> {
    const { heads, assignees } = (await adminApi(TerritoryFilterPeopleDocument))
        .territoryFilterPeople;
    const option = (p: { id: string; name: string }) => ({ value: p.id, label: p.name });
    return { heads: heads.map(option), assignees: assignees.map(option) };
}

export async function createTerritory(input: CreateTerritoryInput): Promise<string> {
    return (await adminApi(CreateTerritoryDocument, { input })).createTerritory.id;
}

export async function addTerritoryPartners(
    territoryId: string,
    partnerIds: string[],
): Promise<void> {
    await adminApi(AddTerritoryPartnersDocument, { territoryId, partnerIds });
}

export async function setTerritoryAssignee(
    territoryId: string,
    administratorId: string,
): Promise<void> {
    await adminApi(SetTerritoryAssigneeDocument, { territoryId, administratorId });
}

export async function renameTerritory(territoryId: string, name: string): Promise<void> {
    await adminApi(RenameTerritoryDocument, { territoryId, name });
}

export async function closeTerritory(territoryId: string): Promise<void> {
    await adminApi(CloseTerritoryDocument, { territoryId });
}

export async function deleteTerritory(territoryId: string): Promise<void> {
    await adminApi(DeleteTerritoryDocument, { territoryId });
}

export async function setTerritoryHead(
    territoryId: string,
    administratorId: string,
): Promise<void> {
    await adminApi(SetTerritoryHeadDocument, { territoryId, administratorId });
}
