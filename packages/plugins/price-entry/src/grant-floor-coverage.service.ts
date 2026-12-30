import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import { outsideScope } from './document-scope-lookup';
import { DocumentScopePort } from './document-scope.port';

// The lowest price an approved below-floor grant lets the counterparty buy each position at, today. Only the positions and prices the approvers saw
// count (grant_floor_line, written when the grant was applied): a position added to the group later, or a price lower than the approved one, is not covered.
@Injectable()
export class GrantFloorCoverageService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: DocumentScopePort = new DocumentScopePort(),
    ) {}

    async approvedPrices(
        ctx: RequestContext,
        counterpartyId: number,
        variantIds: string[],
    ): Promise<Map<string, number>> {
        if (variantIds.length === 0) return new Map();
        const rows = await ctxQueryBounded<{ variantId: string; price: number; request: string }>(
            this.connection,
            ctx,
            `SELECT l."variantId"::text AS "variantId", min(l."approvedPrice")::int AS price,
                    g."sourceApprovalRequestId" AS request
               FROM grant_floor_line l
               JOIN discount_grant g ON g.id = l."discountGrantId"
               JOIN discount_grant_counterparty gc ON gc."discountGrantId" = g.id AND gc."counterpartyId" = $1
              WHERE g."allowsBelowFloor" AND g."validTo" >= now() AND g."frozenAt" IS NULL AND l."variantId" = ANY($2::int[])
              GROUP BY l."variantId", g."sourceApprovalRequestId"`,
            [counterpartyId, variantIds.map(Number)],
        );
        // A grant outside its applicability scope covers nothing.
        const outside = await outsideScope(
            this.scopes,
            ctx,
            rows.map(r => r.request),
            String(counterpartyId),
        );
        const prices = new Map<string, number>();
        for (const row of rows.filter(r => !outside.has(r.request))) {
            const known = prices.get(row.variantId);
            if (known === undefined || row.price < known) prices.set(row.variantId, row.price);
        }
        return prices;
    }
}
