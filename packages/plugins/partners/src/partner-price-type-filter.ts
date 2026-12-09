import type { RequestContext } from '@vendure/core';
import type { PriceTypeAccessService } from '@mivend/plugin-access-control';
import type { ListFilter } from 'shared';

function codesIn(filter: ListFilter | undefined, into: Set<string>): void {
    if (!filter) return;
    const operators = filter.defaultPriceType;
    if (operators && typeof operators === 'object') {
        for (const value of Object.values(operators as Record<string, unknown>)) {
            for (const code of Array.isArray(value) ? value : [value]) {
                if (typeof code === 'string') into.add(code);
            }
        }
    }
    for (const nested of [...(filter._and ?? []), ...(filter._or ?? [])]) codesIn(nested, into);
}

// Filtering by a price type the caller may not read would probe its code.
export async function assertFilterPriceTypesAllowed(
    ctx: RequestContext,
    access: PriceTypeAccessService,
    filter: ListFilter | undefined,
): Promise<void> {
    const codes = new Set<string>();
    codesIn(filter, codes);
    for (const code of codes) await access.assertCodeAllowed(ctx, code);
}
