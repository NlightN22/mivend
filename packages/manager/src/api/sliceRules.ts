import { adminApi } from './client';
import {
    PreviewSalesSliceProductListDocument,
    PreviewSalesSliceRulesDocument,
    SalesSliceProductsDocument,
    SalesSliceRuleDatesDocument,
    SalesSliceRulesDocument,
    SetSalesSliceRulesDocument,
    type TerritoryProductRuleInput,
} from './generated/graphql';
import type { DraftProductPage } from './territoryProduct';
import type { RangePreview, TerritoryRuleItem } from './territoryProductRules';

type Page = { search: string; skip: number; take: number };

export async function fetchSliceRules(setId: string): Promise<TerritoryRuleItem[]> {
    return (await adminApi(SalesSliceRulesDocument, { setId })).salesSliceRules;
}

export async function fetchSliceRuleDates(
    setId: string,
): Promise<{ earliestStart: string | null; defaultStart: string }> {
    return (await adminApi(SalesSliceRuleDatesDocument, { setId })).salesSliceRuleDates;
}

// A product set has no limit, pairs or conflicts; the preview is shaped like the territory one so the editor stays shared.
export async function previewSliceRules(
    setId: string,
    rules: TerritoryProductRuleInput[],
    validFrom: string,
): Promise<RangePreview> {
    const p = (
        await adminApi(PreviewSalesSliceRulesDocument, {
            setId,
            rules,
            validFrom: validFrom || undefined,
        })
    ).previewSalesSliceRules;
    return {
        effectiveProducts: p.matchedProducts,
        productsLimit: p.productsCap,
        overProductsLimit: false,
        pairs: 0,
        pairsLimit: 0,
        overPairsLimit: false,
        conflictCount: 0,
        conflicts: [],
    };
}

export async function setSliceRules(
    setId: string,
    rules: TerritoryProductRuleInput[],
    validFrom: string,
): Promise<void> {
    await adminApi(SetSalesSliceRulesDocument, {
        setId,
        rules,
        validFrom: validFrom || undefined,
    });
}

export async function fetchSliceDraftProducts(
    setId: string,
    rules: TerritoryProductRuleInput[],
    validFrom: string,
    page: Page,
): Promise<DraftProductPage> {
    return (
        await adminApi(PreviewSalesSliceProductListDocument, {
            setId,
            rules,
            validFrom: validFrom || undefined,
            search: page.search || undefined,
            skip: page.skip,
            take: page.take,
        })
    ).previewSalesSliceProductList;
}

export async function fetchSliceProducts(setId: string, page: Page): Promise<DraftProductPage> {
    return (
        await adminApi(SalesSliceProductsDocument, {
            setId,
            search: page.search || undefined,
            skip: page.skip,
            take: page.take,
        })
    ).salesSliceProducts;
}
