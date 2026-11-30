import {
    toVendureFilter,
    type FilterColumn,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { adminApi } from './client';
import {
    CounterpartiesWithoutTerritoryDocument,
    TerritoryCoverageDocument,
    type CounterpartiesWithoutTerritoryQuery,
    type TerritoryCoverageQuery,
    type UnassignedCounterpartyListOptions,
} from './generated/graphql';

export type CoverageCard = TerritoryCoverageQuery['territoryCoverage'][number];
export type UnassignedItem =
    CounterpartiesWithoutTerritoryQuery['counterpartiesWithoutTerritory']['items'][number];

export const UNASSIGNED_SORT_FIELDS = ['name', 'departmentErpId', 'daysWithout'];

export async function fetchCoverageCards(): Promise<CoverageCard[]> {
    return (await adminApi(TerritoryCoverageDocument)).territoryCoverage;
}

export function toUnassignedOptions(
    search: string,
    conditions: FilterCondition[],
    columns: FilterColumn[],
): Pick<UnassignedCounterpartyListOptions, 'filter' | 'search'> {
    return { filter: toVendureFilter(conditions, columns), search: search.trim() || undefined };
}

export async function fetchUnassigned(
    channelId: string,
    options: UnassignedCounterpartyListOptions,
): Promise<{ items: UnassignedItem[]; totalItems: number }> {
    return (await adminApi(CounterpartiesWithoutTerritoryDocument, { channelId, options }))
        .counterpartiesWithoutTerritory;
}
