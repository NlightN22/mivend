import type { StatusBadgeVariant } from '@mivend/ui-kit';
import { i18n } from '../i18n';
import { adminApi } from './client';
import {
    DiscountCounterpartySearchDocument,
    DiscountFacetsDocument,
    ExpiringDiscountGrantsDocument,
    PriceTypeCodesDocument,
    PriceTypeNamesDocument,
    SpecialTermsPriceTypeDocument,
    RequestDiscountGrantDocument,
    SaveDiscountGrantDraftDocument,
    SubmitDiscountGrantDraftDocument,
    type DiscountGrantDraftInput,
} from './generated/graphql';

export type DiscountStatus =
    | 'draft'
    | 'active'
    | 'expiring-soon'
    | 'expired'
    | 'stopped'
    | 'frozen'
    | 'pending'
    | 'rejected'
    | 'returned'
    | 'cancelled';

export function camelKey(key: string): string {
    return key.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
}

// Labels resolve on read so a language switch reaches this module-level list.
export const DISCOUNT_STATUS_OPTIONS: { value: DiscountStatus; readonly label: string }[] = (
    [
        'draft',
        'active',
        'expiring-soon',
        'expired',
        'stopped',
        'frozen',
        'pending',
        'rejected',
        'returned',
        'cancelled',
    ] as const
).map(value => ({
    value,
    get label(): string {
        return i18n.global.t(`discounts.status.${camelKey(value)}`);
    },
}));

// Single source of truth for the row badges and the chips that stand for the same status.
export const DISCOUNT_STATUS_BADGE_VARIANT: Record<DiscountStatus, StatusBadgeVariant> = {
    draft: 'neutral',
    active: 'success',
    'expiring-soon': 'warning',
    expired: 'neutral',
    stopped: 'danger',
    frozen: 'warning',
    pending: 'info',
    rejected: 'danger',
    returned: 'warning',
    cancelled: 'neutral',
};

export interface DiscountGrantInput {
    templateUuid?: string | null;
    priceTypeCode: string;
    facetCode?: string | null;
    facetValueCode?: string | null;
    // Null for a fixed price.
    percent: number | null;
    // Threshold steps instead of a flat percent; the server takes the top step as the percent.
    ladder?: { metric: string; steps: Array<{ threshold: number; percent: number }> } | null;
    benefitType?: string | null;
    fixedPrice?: number | null;
    currencyCode?: string | null;
    productIds?: string[] | null;
    validFrom: string;
    validTo: string;
    justification: string;
    supersedesDiscountRuleId?: string | null;
    counterpartyIds?: string[] | null;
    partnerId?: string | null;
    title?: string | null;
    allowsBelowFloor?: boolean | null;
    fundingOwnPercent?: number | null;
    fundingSupplierPercent?: number | null;
    contractCommitmentId?: string | null;
    commitmentExceptionReason?: string | null;
    commitmentMissAction?: string | null;
    commitmentLevel?: string | null;
}

export async function fetchPriceTypeCodes(): Promise<string[]> {
    const result = await adminApi(PriceTypeCodesDocument);
    return result.priceTypeCodes;
}

export interface FacetOption {
    code: string;
    name: string;
    values: { code: string; name: string }[];
}

export async function fetchFacets(): Promise<FacetOption[]> {
    const { discountFacetOptions } = await adminApi(DiscountFacetsDocument);
    return discountFacetOptions;
}

export async function requestDiscountGrant(input: DiscountGrantInput): Promise<{ id: string }> {
    const result = await adminApi(RequestDiscountGrantDocument, { input });
    return result.requestDiscountGrant;
}

export async function saveDiscountGrantDraft(
    input: DiscountGrantDraftInput,
    id: string | null,
    uuid: string | null,
): Promise<{ id: string }> {
    const result = await adminApi(SaveDiscountGrantDraftDocument, { input, id, uuid });
    return result.saveDiscountGrantDraft;
}

export async function submitDiscountGrantDraft(id: string): Promise<{ id: string }> {
    const result = await adminApi(SubmitDiscountGrantDraftDocument, { id });
    return result.submitDiscountGrantDraft;
}

export interface ExpiringDiscountGrant {
    id: string;
    validTo: string;
    counterparties: { id: string; legalName: string }[];
}

export async function fetchExpiringDiscountGrants(
    withinDays: number,
): Promise<{ items: ExpiringDiscountGrant[]; totalItems: number }> {
    const result = await adminApi(ExpiringDiscountGrantsDocument, { withinDays });
    return result.expiringDiscountGrants;
}

export interface CounterpartyOption {
    value: string;
    label: string;
}

export async function searchDiscountCounterparties(term: string): Promise<CounterpartyOption[]> {
    const result = await adminApi(DiscountCounterpartySearchDocument, { search: term.trim() });
    return result.counterparties.items.map(c => ({ value: c.id, label: c.legalName }));
}

export interface PriceTypeName {
    code: string;
    name: string;
}

// The price type of the customer's main contract; null when it has none.
export async function fetchContractPriceType(
    counterpartyId: string,
): Promise<PriceTypeName | null> {
    const { specialTermsPriceType } = await adminApi(SpecialTermsPriceTypeDocument, {
        counterpartyId,
    });
    return specialTermsPriceType;
}

// A caller who may not read price types gets none and the form shows the codes.
export async function fetchPriceTypeNames(): Promise<PriceTypeName[]> {
    return (await adminApi(PriceTypeNamesDocument)).priceTypes;
}
