import { adminApi } from './client';
import {
    PreviewTerritoryProductRulesDocument,
    SetTerritoryProductRulesDocument,
    TerritoryProductRulesDocument,
    PreviewTerritoryProductListDocument,
    TerritoryRangeBrandsDocument,
    TerritoryRangeCollectionsDocument,
    CharacteristicFilterKeysDocument,
    TerritoryRangeFacetsDocument,
    TerritoryRangeProductsDocument,
    type PreviewTerritoryProductListQuery,
    type TerritoryProductRuleInput,
} from './generated/graphql';
import type { TerritoryRuleItem, TerritoryRulesPreview } from './territoryProductRules';

export interface RangeOption {
    id: string;
    label: string;
}

export interface RangeFacet {
    id: string;
    name: string;
    values: Array<{ id: string; name: string }>;
}

export interface RangeProduct extends RangeOption {
    code: string;
}

const SEARCH_TAKE = 30;

export async function fetchTerritoryRules(
    territoryId: string,
    includeClosed = false,
): Promise<TerritoryRuleItem[]> {
    return (await adminApi(TerritoryProductRulesDocument, { territoryId, includeClosed }))
        .territoryProductRules;
}

export async function previewTerritoryRules(
    territoryId: string,
    rules: TerritoryProductRuleInput[],
    validFrom: string,
): Promise<TerritoryRulesPreview> {
    return (
        await adminApi(PreviewTerritoryProductRulesDocument, {
            territoryId,
            rules,
            validFrom: validFrom || undefined,
        })
    ).previewTerritoryProductRules;
}

export async function setTerritoryRules(
    territoryId: string,
    rules: TerritoryProductRuleInput[],
    validFrom: string,
): Promise<void> {
    await adminApi(SetTerritoryProductRulesDocument, {
        territoryId,
        rules,
        validFrom: validFrom || undefined,
    });
}

// The root collection comes first in the breadcrumbs and carries no information.
const collectionPath = (breadcrumbs: Array<{ name: string }>): string =>
    breadcrumbs
        .slice(1)
        .map(b => b.name)
        .join(' › ');

export async function searchCollections(search: string): Promise<RangeOption[]> {
    const { collections } = await adminApi(TerritoryRangeCollectionsDocument, {
        options: { filter: { name: { contains: search } }, take: SEARCH_TAKE },
    });
    return collections.items.map(c => ({
        id: c.id,
        label: collectionPath(c.breadcrumbs) || c.name,
    }));
}

export async function collectionsByIds(ids: string[]): Promise<RangeOption[]> {
    if (!ids.length) return [];
    const { collections } = await adminApi(TerritoryRangeCollectionsDocument, {
        options: { filter: { id: { in: ids } }, take: ids.length },
    });
    return collections.items.map(c => ({
        id: c.id,
        label: collectionPath(c.breadcrumbs) || c.name,
    }));
}

export type CharacteristicKey = {
    key: string;
    kind: 'number' | 'boolean' | 'text';
    min: number | null;
    max: number | null;
    sampleValues: string[];
};

// Keys of the typed kinds only: the reference ones are chosen through the property facets.
export async function fetchCharacteristicKeys(): Promise<CharacteristicKey[]> {
    const { characteristicFilterKeys } = await adminApi(CharacteristicFilterKeysDocument);
    return characteristicFilterKeys.flatMap(k =>
        k.kind === 'number' || k.kind === 'boolean' || k.kind === 'text'
            ? [{ ...k, kind: k.kind }]
            : [],
    );
}

export async function fetchRangeFacets(): Promise<RangeFacet[]> {
    return (await adminApi(TerritoryRangeFacetsDocument)).facets.items;
}

const toProduct = (p: {
    id: string;
    name: string;
    customFields: { externalId: string | null } | null;
}): RangeProduct => ({ id: p.id, label: p.name, code: p.customFields?.externalId ?? '' });

export async function searchProducts(search: string): Promise<RangeProduct[]> {
    const { products } = await adminApi(TerritoryRangeProductsDocument, {
        options: {
            filter: {
                name: { contains: search },
                externalId: { contains: search },
                sku: { contains: search },
            },
            filterOperator: 'OR',
            take: SEARCH_TAKE,
        },
    });
    return products.items.map(toProduct);
}

export async function productsByIds(ids: string[]): Promise<RangeProduct[]> {
    if (!ids.length) return [];
    const { products } = await adminApi(TerritoryRangeProductsDocument, {
        options: { filter: { id: { in: ids } }, take: ids.length },
    });
    return products.items.map(toProduct);
}

export async function searchBrands(search: string): Promise<RangeOption[]> {
    const { manufacturers } = await adminApi(TerritoryRangeBrandsDocument, { search, take: 30 });
    return manufacturers.map(b => ({ id: b.id, label: b.name }));
}

const BRAND_LOOKUP_PAGE = 50;

export async function brandsByIds(ids: string[]): Promise<RangeOption[]> {
    const pages: string[][] = [];
    for (let i = 0; i < ids.length; i += BRAND_LOOKUP_PAGE) {
        pages.push(ids.slice(i, i + BRAND_LOOKUP_PAGE));
    }
    const answers = await Promise.all(
        pages.map(page => adminApi(TerritoryRangeBrandsDocument, { ids: page, take: page.length })),
    );
    return answers.flatMap(a => a.manufacturers.map(b => ({ id: b.id, label: b.name })));
}

export type DraftProductPage = PreviewTerritoryProductListQuery['previewTerritoryProductList'];

export async function fetchDraftProducts(
    territoryId: string,
    rules: TerritoryProductRuleInput[],
    validFrom: string,
    page: { search: string; skip: number; take: number },
): Promise<DraftProductPage> {
    return (
        await adminApi(PreviewTerritoryProductListDocument, {
            territoryId,
            rules,
            validFrom: validFrom || undefined,
            search: page.search || undefined,
            skip: page.skip,
            take: page.take,
        })
    ).previewTerritoryProductList;
}
