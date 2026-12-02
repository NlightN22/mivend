import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { stateAfter, writeOrderApprovalState } from './order-approval-state';
import type { ApprovalState } from './approval-state';
import type { ClaimedRequest, OutcomePlan } from './outcome-plan';

// Claim and record are two short transactions; the HTTP call happens between them with no lock held.
@Injectable()
export class SqlRequestOutbox {
    constructor(private readonly connection: TransactionalConnection) {}

    claimDue(
        ctx: RequestContext,
        now: Date,
        limit: number,
        leaseMs: number,
    ): Promise<ClaimedRequest[]> {
        return this.connection.withTransaction(ctx, txCtx =>
            ctxQuery<ClaimedRequest[]>(
                this.connection,
                txCtx,
                `WITH due AS (
                    SELECT id FROM external_approval_request
                     WHERE status IN ('queued', 'sent') AND "cancelKey" IS NULL AND "nextRetryAt" <= $1
                     ORDER BY "nextRetryAt" ASC LIMIT $2 FOR UPDATE SKIP LOCKED),
                 claimed AS (
                 UPDATE external_approval_request r
                    SET status = 'sent', "nextRetryAt" = $3, "updatedAt" = now()
                   FROM due WHERE r.id = due.id
                 RETURNING r.id, r."orderId", r."orderUuid", r."idempotencyKey",
                           r.number, r."approvalType", r."requestBody", r."retryCount", r."firstFailedAt")
                 SELECT * FROM claimed`,
                [now, limit, new Date(now.getTime() + leaseMs)],
            ),
        );
    }

    async record(ctx: RequestContext, row: ClaimedRequest, plan: OutcomePlan): Promise<void> {
        await withAggregateLock(
            this.connection,
            ctx,
            `order-approval:${row.orderId}`,
            async txCtx => {
                const updated = await ctxQuery<Array<{ id: number }>>(
                    this.connection,
                    txCtx,
                    `WITH upd AS (UPDATE external_approval_request
                    SET status = $2, "approvalId" = COALESCE($3, "approvalId"), "httpStatus" = $4,
                        "lastError" = $5, "retryCount" = $6, "nextRetryAt" = $7,
                        "firstFailedAt" = $8, "sentAt" = CASE WHEN $9 THEN now() ELSE "sentAt" END,
                        "updatedAt" = now()
                  WHERE id = $1 AND status = 'sent' RETURNING id) SELECT id FROM upd`,
                    [
                        row.id,
                        plan.status,
                        plan.approvalId,
                        plan.httpStatus,
                        plan.lastError,
                        plan.retryCount,
                        plan.nextRetryAt,
                        plan.firstFailedAt,
                        plan.sent,
                    ],
                );
                if (updated.length === 0 || !plan.orderEvent) return;
                const [order] = await ctxQuery<Array<{ state: ApprovalState }>>(
                    this.connection,
                    txCtx,
                    `SELECT "customFieldsApprovalstate" AS state FROM "order" WHERE id = $1`,
                    [row.orderId],
                );
                if (order?.state !== 'AWAITING_APPROVAL') return;
                await writeOrderApprovalState(
                    this.connection,
                    txCtx,
                    row.orderId,
                    stateAfter(order.state, plan.orderEvent),
                    plan.orderReason,
                    plan.orderDetail,
                );
            },
        );
    }
}
