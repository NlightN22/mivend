import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { RebateBelowFloorService } from '@mivend/plugin-rebate';
import { ctxQueryBounded, KEYSET_CEILING } from 'shared';

import { outsideScope } from './document-scope-lookup';
import { DocumentScopePort } from './document-scope.port';

// Counterparties of a live grant, rebate agreement or joined rebate program that allows selling below the floor: their floor does not reserve the highest rebate step (ADR-010, 2026-12-23).
@Injectable()
export class BelowFloorExemptionService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: DocumentScopePort = new DocumentScopePort(),
        private readonly rebates: RebateBelowFloorService = new RebateBelowFloorService(connection),
    ) {}

    async exempt(ctx: RequestContext, counterpartyIds: number[]): Promise<Set<number>> {
        if (counterpartyIds.length === 0) return new Set();
        const rows = await ctxQueryBounded<{ counterpartyId: number; request: string }>(
            this.connection,
            ctx,
            `SELECT gc."counterpartyId", g."sourceApprovalRequestId" AS request
               FROM discount_grant g
               JOIN discount_grant_counterparty gc ON gc."discountGrantId" = g.id
              WHERE g."allowsBelowFloor" AND g."validTo" >= now() AND g."frozenAt" IS NULL AND gc."counterpartyId" = ANY($1::int[])`,
            [counterpartyIds],
            KEYSET_CEILING,
        );
        const exempt = await this.ofRebates(ctx, counterpartyIds);
        for (const id of new Set(rows.map(r => Number(r.counterpartyId)))) {
            const requests = rows.filter(r => Number(r.counterpartyId) === id).map(r => r.request);
            const outside = await outsideScope(this.scopes, ctx, requests, String(id));
            if (requests.some(r => !outside.has(r))) exempt.add(id);
        }
        return exempt;
    }

    // A partner with a live rebate document that allows it lifts the reserve of all its counterparties (#529).
    private async ofRebates(ctx: RequestContext, counterpartyIds: number[]): Promise<Set<number>> {
        const rows = await ctxQueryBounded<{ counterpartyId: number; uuid: string }>(
            this.connection,
            ctx,
            `SELECT pc."counterpartyId", p.uuid FROM partner_counterparty pc JOIN partner p ON p.id = pc."partnerId"
              WHERE pc."counterpartyId" = ANY($1::int[])
                AND pc."validFrom" <= current_date AND (pc."validTo" IS NULL OR pc."validTo" > current_date)`,
            [counterpartyIds],
            KEYSET_CEILING,
        );
        const allowing = await this.rebates.partnersAllowing(ctx, [
            ...new Set(rows.map(r => r.uuid)),
        ]);
        return new Set(rows.filter(r => allowing.has(r.uuid)).map(r => Number(r.counterpartyId)));
    }
}
