import {
    toVendureFilter,
    type FilterColumn,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { adminApi } from './client';
import {
    TaxIdDefectsPageDocument,
    type CounterpartyFilterParameter,
    type TaxIdDefectsPageQuery,
} from './generated/graphql';

export type TaxIdDefectItem = TaxIdDefectsPageQuery['counterpartiesWithoutTaxId']['items'][number];

export interface TaxIdDefectFilters {
    search: string;
    conditions: FilterCondition[];
}

export const BLANK_TAX_ID_FILTERS: TaxIdDefectFilters = { search: '', conditions: [] };

const REASONS = ['EMPTY', 'WRONG_LENGTH', 'REPEATED_DIGIT'];

// An unknown code from a newer server falls back to the neutral label, never to the raw code.
export function reasonKey(code: string): string {
    return `partners.taxIdDefects.reason.${REASONS.includes(code) ? code : 'unknown'}`;
}

// The search box is the counterparty name, added on top of the builder conditions.
export function toTaxIdDefectFilter(
    filters: TaxIdDefectFilters,
    columns: FilterColumn[],
): Record<string, unknown> {
    const filter = toVendureFilter(filters.conditions, columns);
    const search = filters.search.trim();
    if (search)
        filter._and = [...((filter._and as unknown[]) ?? []), { shortName: { contains: search } }];
    return filter;
}

export async function fetchTaxIdDefects(
    filter: Record<string, unknown>,
    take: number,
    skip: number,
): Promise<TaxIdDefectsPageQuery['counterpartiesWithoutTaxId']> {
    return (
        await adminApi(TaxIdDefectsPageDocument, {
            filter: filter as CounterpartyFilterParameter,
            take,
            skip,
        })
    ).counterpartiesWithoutTaxId;
}
