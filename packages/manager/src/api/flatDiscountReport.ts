import {
    conditionsFromQuery,
    conditionsToQuery,
    sanitizeConditions,
    toVendureFilter,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { buildFlatDiscountColumns } from '../components/discounts/flatDiscountColumns';
import { adminApi } from './client';
import {
    FlatDiscountReportDocument,
    type FlatDiscountReportQuery,
    type FlatDiscountReportFilterParameter,
} from './generated/graphql';

export type FlatDiscountPartner = FlatDiscountReportQuery['flatDiscountReport']['items'][number];
export type FlatDiscountLineItem = FlatDiscountPartner['lines'][number];

export interface FlatDiscountFilters {
    search: string;
    conditions: FilterCondition[];
}

export const BLANK_FLAT_DISCOUNT_FILTERS: FlatDiscountFilters = { search: '', conditions: [] };

export const FLAT_DISCOUNT_FILTER_COLUMNS = toFilterColumns(buildFlatDiscountColumns());

export const flatConditionsToQuery = (conditions: FilterCondition[]): string =>
    conditionsToQuery(conditions);
export const flatConditionsFromQuery = (value: string): FilterCondition[] =>
    conditionsFromQuery(value, FLAT_DISCOUNT_FILTER_COLUMNS);
export const restoreFlatConditions = (raw: unknown): FilterCondition[] =>
    sanitizeConditions(raw, FLAT_DISCOUNT_FILTER_COLUMNS);

export function toFlatDiscountOptions(
    filters: FlatDiscountFilters,
    page: number,
    pageSize: number,
): {
    skip: number;
    take: number;
    search?: string;
    filter?: FlatDiscountReportFilterParameter;
} {
    const filter = toVendureFilter(filters.conditions, FLAT_DISCOUNT_FILTER_COLUMNS);
    return {
        skip: (page - 1) * pageSize,
        take: pageSize,
        search: filters.search || undefined,
        filter: Object.keys(filter).length
            ? (filter as FlatDiscountReportFilterParameter)
            : undefined,
    };
}

export async function fetchFlatDiscountReport(
    filters: FlatDiscountFilters,
    page: number,
    pageSize: number,
): Promise<{ items: FlatDiscountPartner[]; totalItems: number }> {
    const result = await adminApi(FlatDiscountReportDocument, {
        options: toFlatDiscountOptions(filters, page, pageSize),
    });
    return result.flatDiscountReport;
}
