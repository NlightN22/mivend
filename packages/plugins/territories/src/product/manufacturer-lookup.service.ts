import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

export const MAX_BRAND_TAKE = 50;
export const MAX_BRAND_IDS = 200;

export interface BrandDto {
    id: string;
    name: string;
}

export function normalizeBrandArgs(args: {
    search?: string | null;
    ids?: Array<string | number> | null;
    take?: number | null;
}): { search: string; ids: number[]; take: number } {
    const ids = [...new Set((args.ids ?? []).map(Number))]
        .filter(id => Number.isInteger(id) && id > 0)
        .slice(0, MAX_BRAND_IDS);
    const take = Math.min(Math.max(Math.trunc(args.take ?? MAX_BRAND_TAKE), 1), MAX_BRAND_TAKE);
    return { search: (args.search ?? '').trim().toLowerCase(), ids, take };
}

// Names of the brands a product rule can filter on; one capped page, active brands unless asked by id.
@Injectable()
export class ManufacturerLookupService {
    constructor(private readonly connection: TransactionalConnection) {}

    list(
        ctx: RequestContext,
        args: { search?: string | null; ids?: Array<string | number> | null; take?: number | null },
    ): Promise<BrandDto[]> {
        const { search, ids, take } = normalizeBrandArgs(args);
        if (args.ids && ids.length === 0 && !search) return Promise.resolve([]);
        const byIds = ids.length > 0;
        return ctxQuery<BrandDto[]>(
            this.connection,
            ctx,
            `SELECT id::text AS id, COALESCE("name", "externalId") AS name FROM manufacturer
             WHERE ($1::int[] IS NOT NULL AND id = ANY($1::int[]))
                OR ($1::int[] IS NULL AND "isActive" AND ($2 = '' OR strpos(lower(COALESCE("name", '')), $2) > 0))
             ORDER BY 2, id LIMIT $3`,
            [byIds ? ids : null, search, take],
        );
    }
}
