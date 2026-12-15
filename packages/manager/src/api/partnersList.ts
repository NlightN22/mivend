import {
    NOT_SPECIFIED_VALUE,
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

// The search box matches the partner name or number, on top of the builder conditions.
export function toPartnerOptions(
    filters: PartnersFilters,
    columns: FilterColumn[],
    responsibleId?: string,
): Pick<PartnerListOptions, 'filter'> {
    const filter = toVendureFilter(filters.conditions, columns);
    const search = filters.search.trim();
    if (search)
        filter._and = [
            ...((filter._and as unknown[]) ?? []),
            { _or: [{ name: { contains: search } }, { number: { contains: search } }] },
        ];
    if (responsibleId)
        filter._and = [
            ...((filter._and as unknown[]) ?? []),
            { responsibleId: { eq: responsibleId } },
        ];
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

const RESPONSIBLE_COLUMN = 'responsible';

export const hasUnassignedCondition = (conditions: FilterCondition[]): boolean =>
    conditions.some(isUnassigned);

const isUnassigned = (c: FilterCondition): boolean =>
    c.columnKey === RESPONSIBLE_COLUMN &&
    c.operator === 'in' &&
    Array.isArray(c.value) &&
    c.value.length === 1 &&
    c.value[0] === NOT_SPECIFIED_VALUE;

// The "no responsible manager" quick view is the "Not specified" member of the manager filter.
export function toggleUnassignedCondition(conditions: FilterCondition[]): FilterCondition[] {
    if (hasUnassignedCondition(conditions)) return conditions.filter(c => !isUnassigned(c));
    return [
        ...conditions,
        { columnKey: RESPONSIBLE_COLUMN, operator: 'in', value: [NOT_SPECIFIED_VALUE] },
    ];
}
