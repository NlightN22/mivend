import { Injectable, Logger } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { CancelPlan, ClaimedCancel } from './cancel-plan';
import { loggerCtx } from './types';

const COMPLETE_LOCALLY = `status = 'completed', outcome = 'cancelled', "outcomeReason" = "cancelReason",
    "completedAt" = now(), "nextRetryAt" = NULL`;

// Intent is written under the order lock; the sender claims and records in two short transactions with the HTTP call between.
@Injectable()
export class SqlRequestCancelStore {
    constructor(private readonly connection: TransactionalConnection) {}

    // The caller holds the order lock. Queued and failed rows never reached the service: they end locally.
    async markOpenForCancel(
        ctx: RequestContext,
        orderId: number,
        reason: string,
        approvalType: string | null = null,
    ): Promise<void> {
        const run = (sql: string): Promise<unknown> =>
            ctxQuery(this.connection, ctx, sql, [orderId, reason, approvalType]);
        await run(
            `UPDATE external_approval_request
                SET ${COMPLETE_LOCALLY}, "cancelKey" = gen_random_uuid(), "cancelReason" = $2,
                    "cancelRequestedAt" = now(), "cancelledAt" = now(), "updatedAt" = now()
              WHERE "orderId" = $1 AND status = 'queued' AND "cancelKey" IS NULL
                AND ($3::text IS NULL OR "approvalType" = $3)`,
        );
        await run(
            `UPDATE external_approval_request
                SET "cancelKey" = gen_random_uuid(), "cancelReason" = $2,
                    "cancelRequestedAt" = now(), "cancelledAt" = now(), "updatedAt" = now()
              WHERE "orderId" = $1 AND status = 'failed' AND "cancelKey" IS NULL
                AND ($3::text IS NULL OR "approvalType" = $3)`,
        );
        await run(
            `UPDATE external_approval_request
                SET "cancelKey" = gen_random_uuid(), "cancelReason" = $2,
                    "cancelRequestedAt" = now(), "cancelNextRetryAt" = now(), "updatedAt" = now()
              WHERE "orderId" = $1 AND status IN ('sent', 'accepted') AND "cancelKey" IS NULL
                AND ($3::text IS NULL OR "approvalType" = $3)`,
        );
    }

    // Rows with an intent whose create never got an approval id end locally once the send lease is over.
    async claimDue(
        ctx: RequestContext,
        now: Date,
        limit: number,
        leaseMs: number,
    ): Promise<ClaimedCancel[]> {
        return this.connection.withTransaction(ctx, async txCtx => {
            const ended = await ctxQuery<Array<{ id: number }>>(
                this.connection,
                txCtx,
                `WITH upd AS (UPDATE external_approval_request
                    SET ${COMPLETE_LOCALLY}, "cancelledAt" = now(), "updatedAt" = now()
                  WHERE "cancelKey" IS NOT NULL AND "cancelledAt" IS NULL AND "approvalId" IS NULL
                    AND status IN ('queued', 'sent') AND "nextRetryAt" <= $1
                RETURNING id) SELECT id FROM upd`,
                [now],
            );
            if (ended.length > 0) {
                Logger.warn(
                    `Ended ${ended.length} cancelled request(s) locally: they were sent without an approval id, a late result is stale`,
                    loggerCtx,
                );
            }
            return ctxQuery<ClaimedCancel[]>(
                this.connection,
                txCtx,
                `WITH due AS (
                    SELECT id FROM external_approval_request
                     WHERE "cancelKey" IS NOT NULL AND "cancelledAt" IS NULL
                       AND "approvalId" IS NOT NULL AND status = 'accepted'
                       AND "cancelNextRetryAt" <= $1
                     ORDER BY "cancelNextRetryAt" ASC LIMIT $2 FOR UPDATE SKIP LOCKED)
                 , claimed AS (UPDATE external_approval_request r
                    SET "cancelNextRetryAt" = $3, "updatedAt" = now()
                   FROM due WHERE r.id = due.id
                 RETURNING r.id, r."orderId", r."approvalId", r."cancelKey", r."cancelReason",
                           r."cancelRequestedAt", r."cancelRetryCount")
                 SELECT * FROM claimed`,
                [now, limit, new Date(now.getTime() + leaseMs)],
            );
        });
    }

    // One guarded statement: a result event that completed the row first keeps its own outcome.
    async record(ctx: RequestContext, row: ClaimedCancel, plan: CancelPlan): Promise<void> {
        const completeLocally = plan.done && plan.finishedOutcome === null;
        const error = plan.finishedOutcome
            ? `already finished: ${plan.finishedOutcome}`
            : plan.error;
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_approval_request
                SET "cancelledAt" = CASE WHEN $2 THEN now() ELSE "cancelledAt" END,
                    "cancelRetryCount" = $4, "cancelNextRetryAt" = $5, "cancelError" = $6,
                    status = CASE WHEN $3 AND status = 'accepted' THEN 'completed' ELSE status END,
                    outcome = CASE WHEN $3 AND status = 'accepted' THEN 'cancelled' ELSE outcome END,
                    "outcomeReason" = CASE WHEN $3 AND status = 'accepted' THEN "cancelReason" ELSE "outcomeReason" END,
                    "completedAt" = CASE WHEN $3 AND status = 'accepted' THEN now() ELSE "completedAt" END,
                    "updatedAt" = now()
              WHERE id = $1 AND "cancelledAt" IS NULL`,
            [row.id, plan.done, completeLocally, plan.retryCount, plan.nextRetryAt, error],
        );
    }
}
