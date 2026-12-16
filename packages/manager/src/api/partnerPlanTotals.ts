import { toVendureFilter } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { adminApi } from './client';
import {
    PartnerPlanTotalLevelDocument,
    PartnerPlanTotalMetricsDocument,
    PartnerPlanTotalsDocument,
    PartnerPlanTotalsForDocument,
    type PartnerPlanTotalFilterParameter,
    type PartnerPlanTotalLevelQuery,
    type PartnerPlanTotalPeriod,
    type PartnerPlanTotalsQuery,
} from './generated/graphql';
import type { CoverageListQuery } from './planCoverage';

export type TotalPeriodInput = PartnerPlanTotalPeriod;
export type TotalLevel = PartnerPlanTotalLevelQuery['partnerPlanTotalLevel'];
export type TotalChild = TotalLevel['children'][number];
export type CustomerTotal = PartnerPlanTotalsQuery['partnerPlanTotals']['items'][number];
export type CustomerTotalPlan = CustomerTotal['parts'][number]['plans'][number];

export const TOTAL_VIEWS = [
    'all',
    'direct',
    'missingPrimary',
    'missingProduct',
    'otherTerritory',
] as const;
export type TotalView = (typeof TOTAL_VIEWS)[number];

const VIEW_FILTERS: Partial<Record<TotalView, PartnerPlanTotalFilterParameter>> = {
    missingPrimary: { missingPrimary: { eq: true } },
    missingProduct: { missingProduct: { eq: true } },
    otherTerritory: { otherTerritory: { eq: true } },
};

export async function fetchTotalMetrics(): Promise<Array<{ code: string; name: string }>> {
    const data = await adminApi(PartnerPlanTotalMetricsDocument);
    return data.salesPlanMetrics.filter(metric => metric.additive);
}

export async function fetchTotalLevel(
    period: TotalPeriodInput,
    person: string,
    page: { skip: number; take: number },
): Promise<TotalLevel> {
    const data = await adminApi(PartnerPlanTotalLevelDocument, {
        period,
        person: person || undefined,
        ...page,
    });
    return data.partnerPlanTotalLevel;
}

export async function fetchCustomerTotals(
    period: TotalPeriodInput,
    person: string,
    query: CoverageListQuery,
    view: TotalView,
): Promise<{ items: CustomerTotal[]; totalItems: number; hiddenPartners: number }> {
    const parts = [toVendureFilter(query.conditions, query.columns), VIEW_FILTERS[view]].filter(
        Boolean,
    ) as PartnerPlanTotalFilterParameter[];
    const data = await adminApi(PartnerPlanTotalsDocument, {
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
    return data.partnerPlanTotals;
}

export async function fetchTotalsFor(
    period: TotalPeriodInput,
    partnerIds: string[],
): Promise<CustomerTotal[]> {
    return (await adminApi(PartnerPlanTotalsForDocument, { period, partnerIds }))
        .partnerPlanTotalsFor;
}
