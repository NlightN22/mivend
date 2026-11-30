import { adminApi } from './client';
import {
    CounterpartyGroupsDocument,
    SetTerritoryControlDocument,
    TerritoryControlsDocument,
    type CounterpartyGroupsQuery,
    type TerritoryControlsQuery,
} from './generated/graphql';

export type TerritoryControl = TerritoryControlsQuery['territoryControls'][number];
export type CounterpartyGroup = CounterpartyGroupsQuery['counterpartyGroups'][number];

// The group directory is a short dictionary of the ERP, so one page of the server maximum holds all of it.
const GROUPS_PAGE = 1000;

export async function fetchTerritoryControls(): Promise<TerritoryControl[]> {
    return (await adminApi(TerritoryControlsDocument)).territoryControls;
}

export async function fetchCounterpartyGroups(): Promise<CounterpartyGroup[]> {
    return (await adminApi(CounterpartyGroupsDocument, { take: GROUPS_PAGE })).counterpartyGroups;
}

export async function setTerritoryControl(
    groupErpId: string,
    channelId: string,
    controlled: boolean,
): Promise<void> {
    await adminApi(SetTerritoryControlDocument, { groupErpId, channelId, controlled });
}
