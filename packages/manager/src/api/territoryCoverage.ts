import {
    toVendureFilter,
    type FilterColumn,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { adminApi } from './client';
import {
    PartnersWithoutTerritoryDocument,
    TerritoryCoverageDocument,
    type PartnersWithoutTerritoryQuery,
    type TerritoryCoverageQuery,
    type UnassignedPartnerListOptions,
} from './generated/graphql';

export type CoverageCard = TerritoryCoverageQuery['territoryCoverage'][number];
export type UnassignedItem =
    PartnersWithoutTerritoryQuery['partnersWithoutTerritory']['items'][number];

export const UNASSIGNED_SORT_FIELDS = ['name', 'counterpartiesCount', 'daysWithout'];

export async function fetchCoverageCards(): Promise<CoverageCard[]> {
    return (await adminApi(TerritoryCoverageDocument)).territoryCoverage;
}

export function toUnassignedOptions(
    search: string,
    conditions: FilterCondition[],
    columns: FilterColumn[],
): Pick<UnassignedPartnerListOptions, 'filter' | 'search'> {
    return { filter: toVendureFilter(conditions, columns), search: search.trim() || undefined };
}

export async function fetchUnassigned(
    channelId: string,
    options: UnassignedPartnerListOptions,
): Promise<{ items: UnassignedItem[]; totalItems: number }> {
    return (await adminApi(PartnersWithoutTerritoryDocument, { channelId, options }))
        .partnersWithoutTerritory;
}
