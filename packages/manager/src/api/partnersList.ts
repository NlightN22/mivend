import {
    conditionsFromQuery,
    conditionsToQuery,
    toVendureFilter,
    type FilterColumn,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { adminApi } from './client';
import {
    PartnersPageDocument,
    type PartnerListOptions,
    type PartnersPageQuery,
} from './generated/graphql';

export type PartnerListItem = PartnersPageQuery['partners']['items'][number];

export interface PartnersFilters {
    search: string;
    conditions: FilterCondition[];
}

export const BLANK_PARTNERS_FILTERS: PartnersFilters = { search: '', conditions: [] };

export const PARTNER_SORT_FIELDS = ['number', 'name', 'status', 'createdAt'];

// The search box is the partner name; a name condition is added on top of the builder ones.
export function toPartnerOptions(
    filters: PartnersFilters,
    columns: FilterColumn[],
): Pick<PartnerListOptions, 'filter'> {
    const filter = toVendureFilter(filters.conditions, columns);
    const search = filters.search.trim();
    if (search)
        filter._and = [...((filter._and as unknown[]) ?? []), { name: { contains: search } }];
    return { filter };
}

export const partnerConditionsToUrl = (conditions: FilterCondition[]): string =>
    conditionsToQuery(conditions);

export const partnerConditionsFromUrl = (
    value: string,
    columns: FilterColumn[],
): FilterCondition[] => conditionsFromQuery(value, columns);

export async function fetchPartners(
    options: PartnerListOptions,
): Promise<{ items: PartnerListItem[]; totalItems: number }> {
    return (await adminApi(PartnersPageDocument, { options })).partners;
}

const REVIEW_COLUMN = 'reviewReason';

export const hasReviewCondition = (conditions: FilterCondition[]): boolean =>
    conditions.some(c => c.columnKey === REVIEW_COLUMN && c.operator === 'notNull');

// The "needs review" quick view is one condition on the review column, on top of the others.
export function toggleReviewCondition(conditions: FilterCondition[]): FilterCondition[] {
    if (hasReviewCondition(conditions))
        return conditions.filter(c => !(c.columnKey === REVIEW_COLUMN && c.operator === 'notNull'));
    return [...conditions, { columnKey: REVIEW_COLUMN, operator: 'notNull', value: '' }];
}
