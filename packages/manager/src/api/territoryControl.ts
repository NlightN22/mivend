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

export async function fetchTerritoryControls(): Promise<TerritoryControl[]> {
    return (await adminApi(TerritoryControlsDocument)).territoryControls;
}

export async function fetchCounterpartyGroups(): Promise<CounterpartyGroup[]> {
    return (await adminApi(CounterpartyGroupsDocument)).counterpartyGroups;
}

export async function setTerritoryControl(
    groupErpId: string,
    channelId: string,
    controlled: boolean,
): Promise<void> {
    await adminApi(SetTerritoryControlDocument, { groupErpId, channelId, controlled });
}
