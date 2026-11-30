import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, ctxQueryBounded, MANAGER_OVERRIDE_APPROVAL_CODE } from 'shared';

import type { ApprovalBodyOptions, ApprovalKind, ApprovalKindLoad } from './approval-kind';
import type { FloorFacts } from './floor-facts';
import { FloorFactsService } from './floor-facts.service';
import { buildFloorRequestBody } from './floor-request-body';
import { FLOOR_APPROVAL_TYPE } from './types';

const SCAN_FACTOR = 5;

@Injectable()
export class FloorApprovalKind implements ApprovalKind {
    readonly approvalType = FLOOR_APPROVAL_TYPE;

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly factsService: FloorFactsService,
    ) {}

    async load(ctx: RequestContext, orderId: number | string): Promise<ApprovalKindLoad> {
        const loaded = await this.factsService.load(ctx, orderId);
        if (loaded.outcome === 'none') return { required: false, reason: loaded.reason };
        if (loaded.outcome === 'decision') {
            return {
                required: false,
                reason: 'floor-less line: waits for a manager decision',
                managerDecision: {
                    orderId: loaded.orderId,
                    approvalState: loaded.approvalState,
                    code: loaded.code,
                },
            };
        }
        if (
            loaded.approvalState === 'APPROVED' &&
            loaded.approvalReason === MANAGER_OVERRIDE_APPROVAL_CODE &&
            !(await this.hasRequest(ctx, loaded.orderUuid))
        ) {
            return { required: false, reason: 'released by a manager' };
        }
        return { ...loaded, required: true };
    }

    buildBody(facts: FloorFacts, version: number, options: ApprovalBodyOptions): object {
        return buildFloorRequestBody(facts, version, options);
    }

    // Candidates are scanned oldest first, then the facts decide; bounded to a recent window.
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
                AND o."updatedAt" < now() - interval '5 minutes'
                AND o."updatedAt" > now() - interval '7 days'
                AND NOT EXISTS (SELECT 1 FROM external_approval_request r
                                 WHERE r."orderUuid"::text = o."customFieldsUuid"
                                   AND r."approvalType" = $1)
              ORDER BY o."updatedAt" ASC`,
            [FLOOR_APPROVAL_TYPE],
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

    private async hasRequest(ctx: RequestContext, orderUuid: string): Promise<boolean> {
        const [row] = await ctxQuery<Array<{ found: boolean }>>(
            this.connection,
            ctx,
            `SELECT EXISTS (SELECT 1 FROM external_approval_request
                             WHERE "orderUuid" = $1 AND "approvalType" = $2) AS found`,
            [orderUuid, FLOOR_APPROVAL_TYPE],
        );
        return row?.found === true;
    }
}
