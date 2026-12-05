import { adminApi } from './client';
import {
    ProductControlRefreshStatesDocument,
    TerritoryProductSizeDocument,
    type ProductControlRefreshStatesQuery,
    type TerritoryProductSizeQuery,
} from './generated/graphql';

export type ControlRefreshState =
    ProductControlRefreshStatesQuery['productControlRefreshStates'][number];
export type ProductSize = NonNullable<TerritoryProductSizeQuery['territoryProductSize']>;

// The share of the per territory pair limit from which the page warns.
const NEAR_LIMIT = 0.8;

export const nearPairLimit = (size: ProductSize): boolean =>
    size.largestPairs >= size.pairsLimit * NEAR_LIMIT;

export const refreshProblemKey = (status: string): 'over_limit' | 'failed' =>
    status === 'over_limit' ? 'over_limit' : 'failed';

export const refreshProblems = (states: ControlRefreshState[]): ControlRefreshState[] =>
    states.filter(state => state.status !== 'ok');

// The oldest check among the channels: everything shown is at least this fresh.
export const oldestCheck = (states: ControlRefreshState[]): string | null =>
    states.map(state => String(state.checkedAt)).sort()[0] ?? null;

export async function fetchControlRefreshStates(): Promise<ControlRefreshState[]> {
    return (await adminApi(ProductControlRefreshStatesDocument)).productControlRefreshStates;
}

export async function fetchProductSize(): Promise<ProductSize | null> {
    return (await adminApi(TerritoryProductSizeDocument)).territoryProductSize ?? null;
}
