import { adminApi } from './client';
import {
    FillTerritoryFromFiltersDocument,
    TerritoryFillPreviewDocument,
    type TerritoryFillCriteriaInput,
    type TerritoryFillPreviewQuery,
} from './generated/graphql';

export type TerritoryFillPreview = TerritoryFillPreviewQuery['previewTerritoryFill'];
export type TerritoryFillItem = TerritoryFillPreview['items'][number];

export const FILL_PREVIEW_TAKE = 50;
// A confirm may add thousands of members in one transaction.
export const FILL_TIMEOUT_MS = 120_000;

export async function previewTerritoryFill(
    territoryId: string,
    criteria: TerritoryFillCriteriaInput,
    validFrom?: string,
): Promise<TerritoryFillPreview> {
    return (
        await adminApi(TerritoryFillPreviewDocument, {
            territoryId,
            criteria,
            take: FILL_PREVIEW_TAKE,
            skip: 0,
            validFrom,
        })
    ).previewTerritoryFill;
}

export async function fillTerritoryFromFilters(
    territoryId: string,
    criteria: TerritoryFillCriteriaInput,
    expectedCount: number,
    validFrom?: string,
): Promise<number> {
    return (
        await adminApi(
            FillTerritoryFromFiltersDocument,
            { territoryId, criteria, expectedCount, validFrom: validFrom || undefined },
            { single: { timeoutMs: FILL_TIMEOUT_MS } },
        )
    ).fillTerritoryFromFilters;
}
