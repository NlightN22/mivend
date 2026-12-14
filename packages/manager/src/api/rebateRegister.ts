import {
    conditionsFromQuery,
    conditionsToQuery,
    toVendureFilter,
    type FilterColumn,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { adminApi } from './client';
import {
    RebateAgreementsRegisterDocument,
    RebateSettlementsRegisterDocument,
    type RebateAgreementListOptions,
    type RebateAgreementsRegisterQuery,
    type RebateSettlementListOptions,
    type RebateSettlementsRegisterQuery,
} from './generated/graphql';

export type RebateAgreementRow = RebateAgreementsRegisterQuery['rebateAgreements']['items'][number];
export type RebateSettlementRow =
    RebateSettlementsRegisterQuery['rebateSettlementsRegister']['items'][number];

export interface RegisterPage<T> {
    items: T[];
    totalItems: number;
    totalItemsCapped: boolean;
}

export interface RegisterFilters {
    search: string;
    conditions: FilterCondition[];
}

export const BLANK_REGISTER_FILTERS: RegisterFilters = { search: '', conditions: [] };

export const AGREEMENT_SORT_FIELDS = ['number', 'partnerName', 'status', 'periodFrom', 'periodTo'];
export const SETTLEMENT_SORT_FIELDS = ['number', 'periodTo', 'factBase', 'amount', 'status'];

// Digits are a document number; anything else is read as a partner name.
export function searchCondition(search: string): Record<string, unknown> | null {
    const text = search.trim();
    if (!text) return null;
    return /^\d+$/.test(text)
        ? { number: { contains: text } }
        : { partnerName: { contains: text } };
}

export function toRegisterFilter(
    filters: RegisterFilters,
    columns: FilterColumn[],
): Record<string, unknown> {
    const filter = toVendureFilter(filters.conditions, columns);
    const search = searchCondition(filters.search);
    if (search) filter._and = [...((filter._and as unknown[]) ?? []), search];
    return filter;
}

export const registerConditionsToUrl = (conditions: FilterCondition[]): string =>
    conditionsToQuery(conditions);

export const registerConditionsFromUrl = (
    value: string,
    columns: FilterColumn[],
): FilterCondition[] => conditionsFromQuery(value, columns);

export async function fetchRebateAgreementRegister(
    options: RebateAgreementListOptions,
): Promise<RegisterPage<RebateAgreementRow>> {
    return (await adminApi(RebateAgreementsRegisterDocument, { options })).rebateAgreements;
}

export async function fetchRebateSettlementRegister(
    options: RebateSettlementListOptions,
): Promise<RegisterPage<RebateSettlementRow>> {
    return (await adminApi(RebateSettlementsRegisterDocument, { options }))
        .rebateSettlementsRegister;
}
