import { adminApi } from './client';
import { TerritoryDefectsDocument, type TerritoryDefectsQuery } from './generated/graphql';

export type TerritoryDefectItem =
    TerritoryDefectsQuery['territoriesWithoutHeadOrResponsible']['items'][number];

// The server list takes no filter: it is a short fix queue, paged by take and skip.
export async function fetchTerritoryDefects(
    _filter: Record<string, unknown>,
    take: number,
    skip: number,
): Promise<TerritoryDefectsQuery['territoriesWithoutHeadOrResponsible']> {
    return (await adminApi(TerritoryDefectsDocument, { take, skip }))
        .territoriesWithoutHeadOrResponsible;
}
