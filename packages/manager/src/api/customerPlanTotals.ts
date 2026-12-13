import { toVendureFilter } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { adminApi } from './client';
import {
    CustomerPlanTotalLevelDocument,
    CustomerPlanTotalMetricsDocument,
    CustomerPlanTotalsDocument,
    CustomerPlanTotalsForDocument,
    type CustomerPlanTotalFilterParameter,
    type CustomerPlanTotalLevelQuery,
    type CustomerPlanTotalPeriod,
    type CustomerPlanTotalsQuery,
} from './generated/graphql';
import type { CoverageListQuery } from './planCoverage';

export type TotalPeriodInput = CustomerPlanTotalPeriod;
export type TotalLevel = CustomerPlanTotalLevelQuery['customerPlanTotalLevel'];
export type TotalChild = TotalLevel['children'][number];
export type CustomerTotal = CustomerPlanTotalsQuery['customerPlanTotals']['items'][number];
export type CustomerTotalPlan = CustomerTotal['parts'][number]['plans'][number];

export const TOTAL_VIEWS = [
    'all',
    'direct',
    'missingPrimary',
    'missingProduct',
    'otherTerritory',
] as const;
export type TotalView = (typeof TOTAL_VIEWS)[number];

const VIEW_FILTERS: Partial<Record<TotalView, CustomerPlanTotalFilterParameter>> = {
    missingPrimary: { missingPrimary: { eq: true } },
    missingProduct: { missingProduct: { eq: true } },
    otherTerritory: { otherTerritory: { eq: true } },
};

export async function fetchTotalMetrics(): Promise<Array<{ code: string; name: string }>> {
    const data = await adminApi(CustomerPlanTotalMetricsDocument);
    return data.salesPlanMetrics.filter(metric => metric.additive);
}

export async function fetchTotalLevel(
    period: TotalPeriodInput,
    person: string,
    page: { skip: number; take: number },
): Promise<TotalLevel> {
    const data = await adminApi(CustomerPlanTotalLevelDocument, {
        period,
        person: person || undefined,
        ...page,
    });
    return data.customerPlanTotalLevel;
}

export async function fetchCustomerTotals(
    period: TotalPeriodInput,
    person: string,
    query: CoverageListQuery,
    view: TotalView,
): Promise<{ items: CustomerTotal[]; totalItems: number; hiddenPartners: number }> {
    const parts = [toVendureFilter(query.conditions, query.columns), VIEW_FILTERS[view]].filter(
        Boolean,
    ) as CustomerPlanTotalFilterParameter[];
    const data = await adminApi(CustomerPlanTotalsDocument, {
        period,
        person: person || undefined,
        options: {
            search: query.search.trim() || undefined,
            sort: { [query.sort.field]: query.sort.dir },
            take: query.take,
            skip: query.skip,
            directOnly: view === 'direct',
            filter: parts.length ? { _and: parts } : undefined,
        },
    });
    return data.customerPlanTotals;
}

export async function fetchTotalsFor(
    period: TotalPeriodInput,
    partnerIds: string[],
): Promise<CustomerTotal[]> {
    return (await adminApi(CustomerPlanTotalsForDocument, { period, partnerIds }))
        .customerPlanTotalsFor;
}
