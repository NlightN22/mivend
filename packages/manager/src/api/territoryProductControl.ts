import { adminApi } from './client';
import {
    PreviewProductControlListDocument,
    PreviewProductControlRulesDocument,
    ProductControlRulesDocument,
    ProductControlSummaryDocument,
    ProductUncoveredCustomersDocument,
    ProductUncoveredProductsDocument,
    SetProductControlRulesDocument,
    type ProductControlSummaryQuery,
    type ProductUncoveredCustomersQuery,
    type TerritoryProductRuleInput,
} from './generated/graphql';
import type { DraftProductPage } from './territoryProduct';
import type { RangePreview, TerritoryRuleItem } from './territoryProductRules';

export type ProductControlSummary = ProductControlSummaryQuery['productControlSummary'];
export type UncoveredCustomer =
    ProductUncoveredCustomersQuery['productUncoveredCustomers']['items'][number];

export async function fetchControlRules(channelId: string): Promise<TerritoryRuleItem[]> {
    return (await adminApi(ProductControlRulesDocument, { channelId })).productControlRules;
}

// The control preview has no pairs or conflicts; it is shaped like the territory one so the editor stays shared.
export async function previewControlRules(
    channelId: string,
    rules: TerritoryProductRuleInput[],
    validFrom: string,
): Promise<RangePreview> {
    const p = (
        await adminApi(PreviewProductControlRulesDocument, {
            channelId,
            rules,
            validFrom: validFrom || undefined,
        })
    ).previewProductControlRules;
    return {
        effectiveProducts: p.effectiveProducts,
        productsLimit: p.productsLimit,
        overProductsLimit: p.overProductsLimit,
        pairs: 0,
        pairsLimit: 0,
        overPairsLimit: false,
        conflictCount: 0,
        conflicts: [],
        uncoveredPairs: p.uncoveredPairs,
    };
}

export async function setControlRules(
    channelId: string,
    rules: TerritoryProductRuleInput[],
    validFrom: string,
): Promise<void> {
    await adminApi(SetProductControlRulesDocument, {
        channelId,
        rules,
        validFrom: validFrom || undefined,
    });
}

export async function fetchControlDraftProducts(
    channelId: string,
    rules: TerritoryProductRuleInput[],
    validFrom: string,
    page: { search: string; skip: number; take: number },
): Promise<DraftProductPage> {
    return (
        await adminApi(PreviewProductControlListDocument, {
            channelId,
            rules,
            validFrom: validFrom || undefined,
            search: page.search || undefined,
            skip: page.skip,
            take: page.take,
        })
    ).previewProductControlList;
}

export async function fetchControlSummary(): Promise<ProductControlSummary> {
    return (await adminApi(ProductControlSummaryDocument)).productControlSummary;
}

export async function fetchUncoveredCustomers(args: {
    search: string;
    skip: number;
    take: number;
}): Promise<{ items: UncoveredCustomer[]; totalItems: number }> {
    return (
        await adminApi(ProductUncoveredCustomersDocument, {
            search: args.search || undefined,
            skip: args.skip,
            take: args.take,
        })
    ).productUncoveredCustomers;
}

export async function fetchUncoveredProducts(
    customer: { counterpartyId: string; channelId: string },
    page: { search: string; skip: number; take: number },
): Promise<DraftProductPage> {
    return (
        await adminApi(ProductUncoveredProductsDocument, {
            ...customer,
            search: page.search || undefined,
            skip: page.skip,
            take: page.take,
        })
    ).productUncoveredProducts;
}
