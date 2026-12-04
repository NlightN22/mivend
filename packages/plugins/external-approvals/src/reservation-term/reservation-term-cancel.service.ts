import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import {
    EventBus,
    OrderStateTransitionEvent,
    RequestContextService,
    TransactionalConnection,
} from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ReservationTermApplyService } from '@mivend/plugin-reservation';
import { ctxQuery, ctxQueryBounded, subscribeAndLog } from 'shared';

import { ORDER_CANCEL_REASON } from '../approval-cancel.service';
import { ApprovalsClient } from '../approvals.client';
import { ApprovalsClientError } from '../approvals-errors';
import { mapCancelResponse, planCancel } from '../cancel-plan';
import type { CancelOutcome, CancelPlan, ClaimedCancel } from '../cancel-plan';
import { EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from '../types';
import type { ExternalApprovalsOptions } from '../types';

const BATCH_SIZE = 10;
const LEASE_MS = 5 * 60_000;

interface OpenRequest {
    id: number;
    version: number;
}

// A cancelled order withdraws its open reservation term request, like the order approval kinds do.
@Injectable()
export class ReservationTermCancelService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly client: ApprovalsClient,
        private readonly terms: ReservationTermApplyService,
        private readonly requestContextService: RequestContextService,
        private readonly eventBus: EventBus,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        subscribeAndLog(
            this.eventBus,
            OrderStateTransitionEvent,
            async event => {
                if (event.toState !== 'Cancelled') return;
                const ctx = await this.requestContextService.create({ apiType: 'admin' });
                await this.cancelForOrder(ctx, String(event.order.id));
            },
            loggerCtx,
        );
    }

    // At most one request of an order is open; the document and the cancel intent commit together.
    async cancelForOrder(ctx: RequestContext, orderId: string): Promise<boolean> {
        const [open] = await ctxQueryBounded<OpenRequest>(
            this.connection,
            ctx,
            `SELECT id, version FROM reservation_term_request
              WHERE "orderId" = $1 AND status = 'submitted'`,
            [orderId],
            1,
        );
        if (!open) return false;
        return this.terms.withRequestLock(ctx, open.id, async txCtx => {
            const decision = await this.terms.applyDecision(txCtx, {
                requestId: open.id,
                version: open.version,
                outcome: 'cancelled',
                comment: ORDER_CANCEL_REASON,
            });
            if (!decision.applied) return false;
            await this.markOutbox(txCtx, open);
            return true;
        });
    }

    async processDue(): Promise<{ cancelClaimed: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        await this.cancelMissed(ctx);
        const rows = await this.claim(ctx, new Date());
        for (const row of rows) {
            const plan = planCancel(row, await this.send(row), new Date());
            if (plan.error && !plan.done) {
                Logger.warn(`Cancel of approval ${row.approvalId}: ${plan.error}`, loggerCtx);
            }
            await this.record(ctx, row, plan);
        }
        return { cancelClaimed: rows.length };
    }

    // The safety net for a lost cancel event.
    private async cancelMissed(ctx: RequestContext): Promise<void> {
        const missed = await ctxQueryBounded<{ orderId: string }>(
            this.connection,
            ctx,
            `SELECT t."orderId" FROM reservation_term_request t
               JOIN "order" o ON o.id::text = t."orderId"
              WHERE t.status = 'submitted' AND o.state = 'Cancelled' ORDER BY t.id LIMIT ${BATCH_SIZE}`,
            [],
            BATCH_SIZE,
        );
        for (const row of missed) await this.cancelForOrder(ctx, row.orderId);
    }

    // A row that never left ends here; one the service may know is cancelled by the sender.
    private async markOutbox(ctx: RequestContext, request: OpenRequest): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_reservation_approval_request
                SET "cancelKey" = gen_random_uuid(), "cancelRequestedAt" = now(), "updatedAt" = now(),
                    status = CASE WHEN status IN ('queued', 'failed') THEN 'completed' ELSE status END,
                    outcome = CASE WHEN status IN ('queued', 'failed') THEN 'cancelled' ELSE outcome END,
                    "completedAt" = CASE WHEN status IN ('queued', 'failed') THEN now() ELSE "completedAt" END,
                    "cancelledAt" = CASE WHEN status IN ('queued', 'failed') THEN now() ELSE NULL END,
                    "cancelNextRetryAt" = CASE WHEN status IN ('queued', 'failed') THEN NULL ELSE now() END
              WHERE "termRequestId" = $1 AND "documentVersion" = $2 AND status <> 'completed'
                AND "cancelKey" IS NULL`,
            [request.id, request.version],
        );
    }

    private claim(ctx: RequestContext, now: Date): Promise<ClaimedCancel[]> {
        return this.connection.withTransaction(ctx, async txCtx => {
            // Sent without an approval id and past the send lease: ended locally, a late result is answered as ours.
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE external_reservation_approval_request
                    SET status = 'completed', outcome = 'cancelled', "completedAt" = now(),
                        "cancelledAt" = now(), "updatedAt" = now()
                  WHERE "cancelKey" IS NOT NULL AND "cancelledAt" IS NULL AND "approvalId" IS NULL
                    AND status IN ('queued', 'sent') AND "nextRetryAt" <= $1`,
                [now],
            );
            return ctxQuery<ClaimedCancel[]>(
                this.connection,
                txCtx,
                `WITH due AS (
                    SELECT id FROM external_reservation_approval_request
                     WHERE "cancelKey" IS NOT NULL AND "cancelledAt" IS NULL
                       AND "approvalId" IS NOT NULL AND "cancelNextRetryAt" <= $1
                     ORDER BY "cancelNextRetryAt" ASC LIMIT ${BATCH_SIZE} FOR UPDATE SKIP LOCKED),
                 claimed AS (
                 UPDATE external_reservation_approval_request r
                    SET "cancelNextRetryAt" = $2, "updatedAt" = now()
                   FROM due WHERE r.id = due.id
                 RETURNING r.id, r."termRequestId" AS "orderId", r."approvalId", r."cancelKey",
                           $3::text AS "cancelReason", r."cancelRequestedAt", r."cancelRetryCount")
                 SELECT * FROM claimed`,
                [now, new Date(now.getTime() + LEASE_MS), ORDER_CANCEL_REASON],
            );
        });
    }

    private async send(row: ClaimedCancel): Promise<CancelOutcome> {
        try {
            const response = await this.client.cancelApproval(
                row.approvalId,
                row.cancelReason,
                row.cancelKey,
            );
            return mapCancelResponse(response.status, response.body);
        } catch (error) {
            const text =
                error instanceof ApprovalsClientError
                    ? `${error.kind}: ${error.message}`
                    : 'unexpected error while cancelling';
            return { kind: 'retry', httpStatus: null, error: text };
        }
    }

    // One guarded statement: a result event that completed the row first keeps its own outcome.
    private async record(ctx: RequestContext, row: ClaimedCancel, plan: CancelPlan): Promise<void> {
        const completeLocally = plan.done && plan.finishedOutcome === null;
        const error = plan.finishedOutcome
            ? `already finished: ${plan.finishedOutcome}`
            : plan.error;
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_reservation_approval_request
                SET "cancelledAt" = CASE WHEN $2 THEN now() ELSE "cancelledAt" END,
                    "cancelRetryCount" = $4, "cancelNextRetryAt" = $5, "cancelError" = $6,
                    status = CASE WHEN $3 AND status <> 'completed' THEN 'completed' ELSE status END,
                    outcome = CASE WHEN $3 AND status <> 'completed' THEN 'cancelled' ELSE outcome END,
                    "completedAt" = CASE WHEN $3 AND status <> 'completed' THEN now() ELSE "completedAt" END,
                    "updatedAt" = now()
              WHERE id = $1 AND "cancelledAt" IS NULL`,
            [row.id, plan.done, completeLocally, plan.retryCount, plan.nextRetryAt, error],
        );
    }
}
