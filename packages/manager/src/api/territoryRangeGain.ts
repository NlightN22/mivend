import { adminApi } from './client';
import {
    ApplyTerritoryRangeGainDocument,
    TerritoryRangeGainDocument,
    type TerritoryRangeGainQuery,
} from './generated/graphql';

export type RangeGain = TerritoryRangeGainQuery['territoryRangeGain'];

export async function fetchRangeGain(
    territoryId: string,
    page: { search: string; skip: number; take: number },
): Promise<RangeGain> {
    return (await adminApi(TerritoryRangeGainDocument, { territoryId, ...page }))
        .territoryRangeGain;
}

export async function applyRangeGain(
    territoryId: string,
    gain: Pick<RangeGain, 'effectiveDate' | 'productCount'>,
): Promise<void> {
    await adminApi(ApplyTerritoryRangeGainDocument, {
        territoryId,
        effectiveDate: gain.effectiveDate,
        productCount: gain.productCount,
    });
}

// A gain that would clash or break a limit cannot be applied as it is.
export const canApplyRangeGain = (gain: RangeGain | null): boolean =>
    gain !== null &&
    gain.productCount > 0 &&
    gain.conflictCount === 0 &&
    !gain.overProductsLimit &&
    !gain.overPairsLimit;
