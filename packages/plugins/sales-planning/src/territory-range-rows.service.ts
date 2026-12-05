import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Territory } from '@mivend/plugin-territories';
import { ctxQueryBounded } from 'shared';

import type { FrozenRangeRow, SplitMode } from './territory-range-split';

export const MAX_RANGE_ROWS = 100_000;

export interface TerritoryRanges {
    mode: SplitMode;
    rows: FrozenRangeRow[];
}

// The product ranges of a territory plan's customers, as the version froze them.
@Injectable()
export class TerritoryRangeRowsService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Null without customers or territory; no rows means no product range inside the period.
    async rangesFor(
        ctx: RequestContext,
        versionId: number,
        territoryId: number,
        customerErpIds: readonly string[],
        period: { from: string; to: string },
    ): Promise<TerritoryRanges | null> {
        if (customerErpIds.length === 0) return null;
        const territory = await this.connection
            .getRepository(ctx, Territory)
            .findOneBy({ id: territoryId });
        if (!territory) return null;
        const mode: SplitMode = territory.type === 'product' ? 'product' : 'primary';
        const rows = await ctxQueryBounded<FrozenRangeRow>(
            this.connection,
            ctx,
            `SELECT "customerErpId", "productErpId", "productTerritoryId", "validFrom"::text AS "validFrom", "validTo"::text AS "validTo"
             FROM "sales_plan_version_range"
             WHERE "versionId" = $1 AND "customerErpId" = ANY($2::text[])
               AND "validFrom" <= $4::date AND ("validTo" IS NULL OR "validTo" > $3::date)`,
            [versionId, customerErpIds, period.from, period.to],
            MAX_RANGE_ROWS,
        );
        return { mode, rows };
    }
}
