import {
    conditionsFromQuery,
    conditionsToQuery,
    toVendureFilter,
    type FilterColumn,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { adminApi } from './client';
import {
    TerritoriesPageDocument,
    type TerritoriesPageQuery,
    type TerritoryListOptions,
} from './generated/graphql';

export type TerritoryListItem = TerritoriesPageQuery['territories']['items'][number];

export interface TerritoriesFilters {
    search: string;
    view: string;
    conditions: FilterCondition[];
}

export const BLANK_TERRITORIES_FILTERS: TerritoriesFilters = {
    search: '',
    view: 'all',
    conditions: [],
};

// A chip maps to the server status; the portal's "closed" is the stored `inactive`.
export const TERRITORY_VIEWS = [
    { key: 'all', status: '' },
    { key: 'active', status: 'active' },
    { key: 'closed', status: 'inactive' },
] as const;

export const TERRITORY_SORT_FIELDS = ['code', 'name', 'channel', 'status', 'createdAt'];

export function toTerritoryOptions(
    filters: TerritoriesFilters,
    columns: FilterColumn[],
): Pick<TerritoryListOptions, 'filter' | 'search'> {
    const filter = toVendureFilter(filters.conditions, columns);
    const view = TERRITORY_VIEWS.find(v => v.key === filters.view);
    if (view?.status)
        filter._and = [...((filter._and as unknown[]) ?? []), { status: { eq: view.status } }];
    const search = filters.search.trim();
    return { filter, search: search || undefined };
}

export const territoryConditionsToUrl = (conditions: FilterCondition[]): string =>
    conditionsToQuery(conditions);

export const territoryConditionsFromUrl = (
    value: string,
    columns: FilterColumn[],
): FilterCondition[] => conditionsFromQuery(value, columns);

export async function fetchTerritories(
    options: TerritoryListOptions,
): Promise<{ items: TerritoryListItem[]; totalItems: number }> {
    return (await adminApi(TerritoriesPageDocument, { options })).territories;
}
