import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, KEYSET_CEILING } from 'shared';

import { outsideScope } from './document-scope-lookup';
import { DocumentScopePort } from './document-scope.port';

// Counterparties of a live document that allows selling below the floor: their floor does not reserve the highest rebate step (ADR-010, 2026-12-23).
@Injectable()
export class BelowFloorExemptionService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: DocumentScopePort = new DocumentScopePort(),
    ) {}

    async exempt(ctx: RequestContext, counterpartyIds: number[]): Promise<Set<number>> {
        if (counterpartyIds.length === 0) return new Set();
        const rows = await ctxQueryBounded<{ counterpartyId: number; request: string }>(
            this.connection,
            ctx,
            `SELECT gc."counterpartyId", g."sourceApprovalRequestId" AS request
               FROM discount_grant g
               JOIN discount_grant_counterparty gc ON gc."discountGrantId" = g.id
              WHERE g."allowsBelowFloor" AND g."validTo" >= now() AND gc."counterpartyId" = ANY($1::int[])`,
            [counterpartyIds],
            KEYSET_CEILING,
        );
        const exempt = new Set<number>();
        for (const id of new Set(rows.map(r => Number(r.counterpartyId)))) {
            const requests = rows.filter(r => Number(r.counterpartyId) === id).map(r => r.request);
            const outside = await outsideScope(this.scopes, ctx, requests, String(id));
            if (requests.some(r => !outside.has(r))) exempt.add(id);
        }
        return exempt;
    }
}
