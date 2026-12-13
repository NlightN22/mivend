import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

// The lowest price an approved below-floor grant lets the counterparty buy each position at, today. Only the positions and prices the approvers saw
// count (grant_floor_line, written when the grant was applied): a position added to the group later, or a price lower than the approved one, is not covered.
@Injectable()
export class GrantFloorCoverageService {
    constructor(private readonly connection: TransactionalConnection) {}

    async approvedPrices(
        ctx: RequestContext,
        counterpartyId: number,
        variantIds: string[],
    ): Promise<Map<string, number>> {
        if (variantIds.length === 0) return new Map();
        const rows = await ctxQueryBounded<{ variantId: string; price: number }>(
            this.connection,
            ctx,
            `SELECT l."variantId"::text AS "variantId", min(l."approvedPrice")::int AS price
               FROM grant_floor_line l
               JOIN discount_grant g ON g.id = l."discountGrantId"
               JOIN discount_grant_counterparty gc ON gc."discountGrantId" = g.id AND gc."counterpartyId" = $1
              WHERE g."allowsBelowFloor" AND g."validTo" >= now() AND l."variantId" = ANY($2::int[])
              GROUP BY l."variantId"`,
            [counterpartyId, variantIds.map(Number)],
        );
        return new Map(rows.map(r => [r.variantId, r.price]));
    }
}
