import {
    toVendureFilter,
    type FilterColumn,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { adminApi } from './client';
import {
    SalesPlanFrozenPartnersDocument,
    SalesPlanFrozenPairsDocument,
    SalesPlanLineFactsDocument,
    type SalesPlanFrozenPartnerListOptions,
    type SalesPlanFrozenPartnersQuery,
    type SalesPlanFrozenPairListOptions,
    type SalesPlanFrozenPairsQuery,
    type SalesPlanLineFactsQuery,
} from './generated/graphql';
import { FACT_REQUEST } from './salesPlans';

export type FrozenPartner =
    SalesPlanFrozenPartnersQuery['salesPlanFrozenPartners']['items'][number];
export type FrozenPairPage = SalesPlanFrozenPairsQuery['salesPlanFrozenPairs'];
export type FrozenPair = FrozenPairPage['items'][number];
export type LineFact = SalesPlanLineFactsQuery['salesPlanLineFacts']['rows'][number];

export interface FrozenFilters {
    search: string;
    conditions: FilterCondition[];
}

export interface FrozenRequest {
    filters: FrozenFilters;
    columns: FilterColumn[];
    sort: { field: string; dir: 'ASC' | 'DESC' };
    take: number;
    skip: number;
}

export function frozenOptions<T>(request: FrozenRequest): T {
    return {
        take: request.take,
        skip: request.skip,
        search: request.filters.search.trim() || undefined,
        filter: toVendureFilter(request.filters.conditions, request.columns),
        sort: { [request.sort.field]: request.sort.dir },
    } as T;
}

export async function fetchFrozenPartners(
    versionId: string,
    metric: string,
    request: FrozenRequest,
): Promise<SalesPlanFrozenPartnersQuery['salesPlanFrozenPartners']> {
    const options = frozenOptions<SalesPlanFrozenPartnerListOptions>(request);
    const data = await adminApi(SalesPlanFrozenPartnersDocument, { versionId, metric, options });
    return data.salesPlanFrozenPartners;
}

export async function fetchFrozenPairs(
    versionId: string,
    request: FrozenRequest,
): Promise<FrozenPairPage> {
    const options = frozenOptions<SalesPlanFrozenPairListOptions>(request);
    return (await adminApi(SalesPlanFrozenPairsDocument, { versionId, options }))
        .salesPlanFrozenPairs;
}

export async function fetchLineFacts(versionId: string, lineIds: string[]): Promise<LineFact[]> {
    return (await adminApi(SalesPlanLineFactsDocument, { versionId, lineIds }, FACT_REQUEST))
        .salesPlanLineFacts.rows;
}
