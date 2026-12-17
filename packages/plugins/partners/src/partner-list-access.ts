import { ForbiddenError, type RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import type { ListFilter, ListSort } from 'shared';

const CREDIT_KEYS = ['creditLimitAmount', 'creditUsedMinor', 'turnover12mMinor'];
const TERRITORY_KEYS = ['territoryId'];

export const canReadPartnerFigures = (ctx: RequestContext): boolean =>
    ctx.userHasPermissions([CustomPermission.ReadCounterpartyCredit.Permission]);

export const canReadPartnerTerritories = (ctx: RequestContext): boolean =>
    ctx.userHasPermissions([CustomPermission.ReadTerritories.Permission]);

function usedKeys(filter: ListFilter | undefined, keys: string[], into: Set<string>): void {
    if (!filter) return;
    for (const [key, value] of Object.entries(filter)) {
        if (key === '_and' || key === '_or') {
            if (Array.isArray(value)) value.forEach(f => usedKeys(f as ListFilter, keys, into));
        } else if (keys.includes(key) && value != null) into.add(key);
    }
}

// Filtering or sorting by a figure would reveal what the field refuses to show.
export function assertPartnerListAccess(
    ctx: RequestContext,
    filter: ListFilter | undefined,
    sort: ListSort | undefined,
): void {
    const used = new Set<string>();
    usedKeys(filter, [...CREDIT_KEYS, ...TERRITORY_KEYS], used);
    for (const [key, dir] of Object.entries(sort ?? {})) if (dir) used.add(key);
    if ([...used].some(k => CREDIT_KEYS.includes(k)) && !canReadPartnerFigures(ctx))
        throw new ForbiddenError();
    if ([...used].some(k => TERRITORY_KEYS.includes(k)) && !canReadPartnerTerritories(ctx))
        throw new ForbiddenError();
}
