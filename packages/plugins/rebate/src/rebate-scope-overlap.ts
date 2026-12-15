import type { RebateGoodsCondition, RebateTurnoverFilter } from './rebate-turnover-filter';

export type RebateScopeFilter = RebateTurnoverFilter | 'outside' | null;

// Categories never prove two scopes apart: sales expand a category with its subtree and a product sits in several.
const DIMENSIONS = ['productIds', 'manufacturerIds'] as const;

const common = (a: string[] | undefined, b: string[] | undefined): boolean =>
    !a?.length || !b?.length || a.some(value => b.includes(value));

// Two conditions are apart only when one list they both restrict shares no value.
const conditionsApart = (a: RebateGoodsCondition, b: RebateGoodsCondition): boolean =>
    DIMENSIONS.some(dimension => !common(a[dimension], b[dimension]));

const goodsApart = (a: RebateTurnoverFilter, b: RebateTurnoverFilter): boolean =>
    a.include.length > 0 &&
    b.include.length > 0 &&
    a.include.every(x => b.include.every(y => conditionsApart(x, y)));

const counterpartiesApart = (a: RebateTurnoverFilter, b: RebateTurnoverFilter): boolean =>
    a.counterpartyIds !== null &&
    b.counterpartyIds !== null &&
    !a.counterpartyIds.some(id => b.counterpartyIds?.includes(id));

// Excluded goods only shrink a scope, so they are ignored; an unknown scope counts as overlapping.
export function scopesApart(a: RebateScopeFilter, b: RebateScopeFilter): boolean {
    if (a === 'outside' || b === 'outside') return true;
    if (a === null || b === null) return false;
    return goodsApart(a, b) || counterpartiesApart(a, b);
}
