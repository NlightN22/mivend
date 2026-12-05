import {
    toVendureFilter,
    type FilterColumn,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { adminApi } from './client';
import {
    TerritoryOutsidePlanCustomersDocument,
    TerritoryOutsidePlanProductsDocument,
    TerritoryPlanCoverageDocument,
    TerritoryPlanStateCountsDocument,
    TerritoryPlanStatesDocument,
    type TerritoryOutsidePlanCustomersQuery,
    type TerritoryPlanCoverageQuery,
    type TerritoryPlanStateFilterParameter,
    type TerritoryPlanStatesQuery,
    type TerritoryPlanStateListOptions,
} from './generated/graphql';
import type { DraftProductPage } from './territoryProduct';

export type CoverageType = 'primary' | 'product';
export type PlanCoverageSummary = TerritoryPlanCoverageQuery['territoryPlanCoverage'];
export type PlanStateItem = TerritoryPlanStatesQuery['territoryPlanStates']['items'][number];
export type OutsideCustomer =
    TerritoryOutsidePlanCustomersQuery['territoryOutsidePlanCustomers']['items'][number];

export const PLAN_STATE_VIEWS = ['all', 'withoutPlan', 'withoutAssignee', 'outside'] as const;
export type PlanStateView = (typeof PLAN_STATE_VIEWS)[number];
export type PlanStateCounts = Record<PlanStateView, number>;

export const PLAN_STATES = ['planned', 'noPlan', 'cancelled'] as const;
export const PLAN_STATE_VARIANT = {
    planned: 'success',
    noPlan: 'warning',
    cancelled: 'danger',
} as const;
export const ASSIGNEE_STATES = ['assigned', 'none'] as const;

// Mirrors the aliases of TerritoryPlanStateCounts in planCoverage.graphql.
const VIEW_FILTERS: Record<PlanStateView, TerritoryPlanStateFilterParameter | null> = {
    all: null,
    withoutPlan: { planState: { in: ['noPlan', 'cancelled'] } },
    withoutAssignee: { assignee: { eq: 'none' }, members: { gt: 0 } },
    outside: { outsideCustomers: { gt: 0 } },
};

export interface CoverageListQuery {
    search: string;
    conditions: FilterCondition[];
    columns: FilterColumn[];
    sort: { field: string; dir: 'ASC' | 'DESC' };
    take: number;
    skip: number;
}

type TerritoryPlanListPaging = Pick<TerritoryPlanStateListOptions, 'search' | 'take' | 'skip'> & {
    sort: Record<string, 'ASC' | 'DESC'>;
};

const base = (query: CoverageListQuery): TerritoryPlanListPaging => ({
    search: query.search.trim() || undefined,
    sort: { [query.sort.field]: query.sort.dir },
    take: query.take,
    skip: query.skip,
});

export function planStateOptions(
    query: CoverageListQuery,
    view: PlanStateView,
): TerritoryPlanStateListOptions {
    const parts = [toVendureFilter(query.conditions, query.columns), VIEW_FILTERS[view]].filter(
        Boolean,
    ) as TerritoryPlanStateFilterParameter[];
    return { ...base(query), filter: parts.length ? { _and: parts } : undefined };
}

export async function fetchPlanCoverage(type: CoverageType): Promise<PlanCoverageSummary> {
    return (await adminApi(TerritoryPlanCoverageDocument, { type })).territoryPlanCoverage;
}

export async function fetchPlanStateCounts(type: CoverageType): Promise<PlanStateCounts> {
    const data = await adminApi(TerritoryPlanStateCountsDocument, { type });
    return {
        all: data.all.totalItems,
        withoutPlan: data.withoutPlan.totalItems,
        withoutAssignee: data.withoutAssignee.totalItems,
        outside: data.outside.totalItems,
    };
}

export async function fetchPlanStates(
    type: CoverageType,
    query: CoverageListQuery,
    view: PlanStateView,
): Promise<{ items: PlanStateItem[]; totalItems: number }> {
    const options = planStateOptions(query, view);
    return (await adminApi(TerritoryPlanStatesDocument, { type, options })).territoryPlanStates;
}

export async function fetchOutsideCustomers(
    type: CoverageType,
    query: CoverageListQuery,
): Promise<{ items: OutsideCustomer[]; totalItems: number }> {
    const options = { ...base(query), filter: toVendureFilter(query.conditions, query.columns) };
    return (await adminApi(TerritoryOutsidePlanCustomersDocument, { type, options }))
        .territoryOutsidePlanCustomers;
}

export async function fetchOutsideProducts(
    customer: { territoryId: string; counterpartyId: string },
    page: { search: string; skip: number; take: number },
): Promise<DraftProductPage> {
    return (
        await adminApi(TerritoryOutsidePlanProductsDocument, {
            territoryId: customer.territoryId,
            counterpartyId: customer.counterpartyId,
            search: page.search.trim() || undefined,
            skip: page.skip,
            take: page.take,
        })
    ).territoryOutsidePlanProducts;
}
