import {
    conditionsFromQuery,
    conditionsToQuery,
    toVendureFilter,
    type FilterColumn,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { adminApi } from './client';
import {
    SiteRegistryPageDocument,
    type SiteListOptions,
    type SiteRegistryPageQuery,
} from './generated/graphql';

export type SiteRegistryItem = SiteRegistryPageQuery['siteList']['items'][number];

export interface SitesFilters {
    search: string;
    conditions: FilterCondition[];
}

export const BLANK_SITES_FILTERS: SitesFilters = { search: '', conditions: [] };

export const SITE_SORT_FIELDS = ['number', 'name', 'address', 'counterpartyName', 'lastCheckedAt'];

// The checks a site can fail; UNCONFIRMED is the location nobody confirmed yet.
export const SITE_CHECK_CODES = ['NO_ADDRESS', 'NO_LOCATION', 'INACTIVE', 'UNCONFIRMED'];

// The search box looks in the name and in the address; the builder conditions come on top.
export function toSiteOptions(
    filters: SitesFilters,
    columns: FilterColumn[],
): Pick<SiteListOptions, 'filter'> {
    const filter = toVendureFilter(filters.conditions, columns);
    const search = filters.search.trim();
    if (search)
        filter._and = [
            ...((filter._and as unknown[]) ?? []),
            { _or: [{ name: { contains: search } }, { address: { contains: search } }] },
        ];
    return { filter };
}

export const siteConditionsToUrl = (conditions: FilterCondition[]): string =>
    conditionsToQuery(conditions);

export const siteConditionsFromUrl = (value: string, columns: FilterColumn[]): FilterCondition[] =>
    conditionsFromQuery(value, columns);

export async function fetchSites(
    options: SiteListOptions,
): Promise<{ items: SiteRegistryItem[]; totalItems: number }> {
    return (await adminApi(SiteRegistryPageDocument, { options })).siteList;
}

export function checkKey(code: string): string {
    return `sites.check.${SITE_CHECK_CODES.includes(code) ? code : 'unknown'}`;
}
