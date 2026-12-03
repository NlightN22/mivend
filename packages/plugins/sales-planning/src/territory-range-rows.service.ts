import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Territory } from '@mivend/plugin-territories';
import { ctxQueryBounded } from 'shared';

import type { RangeRow, SplitMode } from './territory-range-split';

export const MAX_RANGE_ROWS = 100_000;

export interface TerritoryRanges {
    mode: SplitMode;
    rows: RangeRow[];
}

// The product ranges of a territory plan's customers, read from the derived counterparty x product periods.
@Injectable()
export class TerritoryRangeRowsService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Null when no customer has a product range inside the period: the plan then keeps the plain fact.
    async rangesFor(
        ctx: RequestContext,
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
        const rows = await ctxQueryBounded<RangeRow>(
            this.connection,
            ctx,
            `SELECT c."erpId" AS "customerErpId", p."customFieldsExternalid" AS "productErpId",
                    cp."validFrom"::text AS "validFrom", cp."validTo"::text AS "validTo"
             FROM "territory_counterparty_product" cp
             JOIN "counterparty" c ON c."id" = cp."counterpartyId"
             JOIN "product" p ON p."id" = cp."productId"
             WHERE c."erpId" = ANY($1::text[])
               AND cp."channelId" = $2
               AND cp."territoryId" ${mode === 'product' ? '=' : '<>'} $3
               AND p."customFieldsExternalid" IS NOT NULL AND p."customFieldsExternalid" <> ''
               AND cp."validFrom" <= $5::date AND (cp."validTo" IS NULL OR cp."validTo" > $4::date)`,
            [customerErpIds, territory.channelId, territoryId, period.from, period.to],
            MAX_RANGE_ROWS,
        );
        return rows.length === 0 ? null : { mode, rows };
    }
}
