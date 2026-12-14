import { adminApi } from './client';
import {
    CreateStaffPositionDocument,
    SetStaffPositionHolderDocument,
    SetTerritoryPositionDocument,
    StaffPositionsPageDocument,
    TerritoryVacanciesPageDocument,
    VacateStaffPositionDocument,
    type StaffPositionsPageQuery,
    type TerritoryVacanciesPageQuery,
    type TerritoryVacancyFilterParameter,
} from './generated/graphql';

export type StaffPositionItem = StaffPositionsPageQuery['staffPositions']['items'][number];
export type TerritoryVacancyItem =
    TerritoryVacanciesPageQuery['territoryVacancies']['items'][number];

const PICK_LIMIT = 200;

// Vacancies come first; the server reaches only the positions of the caller's area.
export async function fetchStaffPositions(): Promise<StaffPositionItem[]> {
    const data = await adminApi(StaffPositionsPageDocument, { options: { take: PICK_LIMIT } });
    return data.staffPositions.items;
}

export async function fetchTerritoryVacancies(
    filter: Record<string, unknown>,
    take: number,
    skip: number,
): Promise<TerritoryVacanciesPageQuery['territoryVacancies']> {
    const options = { take, skip, filter: filter as TerritoryVacancyFilterParameter };
    return (await adminApi(TerritoryVacanciesPageDocument, { options })).territoryVacancies;
}

export async function createStaffPosition(name: string): Promise<string> {
    return (await adminApi(CreateStaffPositionDocument, { name })).createStaffPosition.id;
}

export async function setStaffPositionHolder(
    positionId: string,
    administratorId: string,
): Promise<void> {
    await adminApi(SetStaffPositionHolderDocument, { positionId, administratorId });
}

export async function vacateStaffPosition(positionId: string): Promise<void> {
    await adminApi(VacateStaffPositionDocument, { positionId });
}

export async function setTerritoryPosition(territoryId: string, positionId: string): Promise<void> {
    await adminApi(SetTerritoryPositionDocument, { territoryId, positionId });
}
