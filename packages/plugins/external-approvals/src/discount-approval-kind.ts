import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import type { ApprovalBodyOptions, ApprovalKind, ApprovalKindLoad } from './approval-kind';
import type { DiscountFacts } from './discount-facts';
import { DiscountFactsService } from './discount-facts.service';
import { buildDiscountRequestBody } from './discount-request-body';
import { DISCOUNT_APPROVAL_TYPE } from './types';

const SCAN_FACTOR = 5;

@Injectable()
export class DiscountApprovalKind implements ApprovalKind {
    readonly approvalType = DISCOUNT_APPROVAL_TYPE;

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly factsService: DiscountFactsService,
    ) {}

    async load(ctx: RequestContext, orderId: number | string): Promise<ApprovalKindLoad> {
        const loaded = await this.factsService.load(ctx, orderId);
        if (loaded.outcome === 'none') return { required: false, reason: loaded.reason };
        if (loaded.outcome === 'decision') {
            return {
                required: false,
                reason: 'manual discount cannot be requested: waits for a manager decision',
                managerDecision: {
                    orderId: loaded.orderId,
                    approvalState: loaded.approvalState,
                    code: loaded.code,
                },
            };
        }
        return { ...loaded, required: true };
    }

    buildBody(facts: DiscountFacts, version: number, options: ApprovalBodyOptions): object {
        return buildDiscountRequestBody(facts, version, options);
    }

    // Candidates are scanned oldest first, then the facts decide; the state filter keeps the set small, so a long-held order still gets its request.
    async findUnrequested(ctx: RequestContext, limit: number): Promise<number[]> {
        const rows = await ctxQueryBounded<{ id: number }>(
            this.connection,
            ctx,
            `SELECT o.id FROM "order" o
              WHERE o.state <> 'Cancelled' AND o."customFieldsUuid" IS NOT NULL
                AND o."customFieldsErporderid" IS NULL
                AND COALESCE(o."customFieldsIsexternal", false) = false
                AND o."customFieldsApprovalstate" <> 'NEEDS_MANAGER_DECISION'
                AND o."customFieldsReservationstate" IN ('AWAITING_CONFIRMATION', 'RESERVED')
                AND EXISTS (SELECT 1 FROM order_line ol WHERE ol."orderId" = o.id
                             AND ol."customFieldsManualunitprice" IS NOT NULL)
                AND o."updatedAt" < now() - interval '5 minutes'
                AND NOT EXISTS (SELECT 1 FROM external_approval_request r
                                 WHERE r."orderUuid"::text = o."customFieldsUuid"
                                   AND r."approvalType" = $1)
              ORDER BY o."updatedAt" ASC`,
            [DISCOUNT_APPROVAL_TYPE],
            Math.floor(limit) * SCAN_FACTOR,
        );
        const ids: number[] = [];
        for (const { id } of rows) {
            const loaded = await this.load(ctx, id);
            if (loaded.required || loaded.managerDecision) ids.push(id);
            if (ids.length >= limit) break;
        }
        return ids;
    }
}
