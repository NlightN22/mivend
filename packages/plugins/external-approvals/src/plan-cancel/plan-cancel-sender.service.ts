import { Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { SalesPlanCancellationDecisionService, planLockKey } from '@mivend/plugin-sales-planning';
import { ctxQuery, withAggregateLock } from 'shared';

import { ApprovalsClient } from '../approvals.client';
import { ApprovalsClientError } from '../approvals-errors';
import { failureDetail } from '../outcome-plan';
import { planPlanOutcome } from '../plan/plan-request-sender.service';
import { mapResponse } from '../response-mapping';
import type { ApprovalsOutcome } from '../response-mapping';
import { loggerCtx } from '../types';

const BATCH_SIZE = 10;
const LEASE_MS = 5 * 60_000;

interface ClaimedCancelRequest {
    id: number;
    cancellationId: number;
    documentVersion: number;
    idempotencyKey: string;
    requestBody: Record<string, unknown>;
    retryCount: number;
    firstFailedAt: Date | null;
}

type Plan = ReturnType<typeof planPlanOutcome>;

// Claim and record are two short transactions; the HTTP call happens between them with no lock held.
@Injectable()
export class PlanCancelSenderService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly client: ApprovalsClient,
        private readonly cancellations: SalesPlanCancellationDecisionService,
        private readonly requestContextService: RequestContextService,
    ) {}

    async processDue(): Promise<{ claimed: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const rows = await this.claimDue(ctx, new Date());
        for (const row of rows) {
            const plan = planPlanOutcome(row, await this.send(row), new Date());
            await this.record(ctx, row, plan);
        }
        return { claimed: rows.length };
    }

    private claimDue(ctx: RequestContext, now: Date): Promise<ClaimedCancelRequest[]> {
        return this.connection.withTransaction(ctx, txCtx =>
            ctxQuery<ClaimedCancelRequest[]>(
                this.connection,
                txCtx,
                `WITH due AS (
                    SELECT id FROM external_plan_cancel_request
                     WHERE status IN ('queued', 'sent') AND "nextRetryAt" <= $1
                     ORDER BY "nextRetryAt" ASC LIMIT ${BATCH_SIZE} FOR UPDATE SKIP LOCKED),
                 claimed AS (
                 UPDATE external_plan_cancel_request r
                    SET status = 'sent', "nextRetryAt" = $2, "updatedAt" = now()
                   FROM due WHERE r.id = due.id
                 RETURNING r.id, r."cancellationId", r."documentVersion", r."idempotencyKey",
                           r."requestBody", r."retryCount", r."firstFailedAt")
                 SELECT * FROM claimed`,
                [now, new Date(now.getTime() + LEASE_MS)],
            ),
        );
    }

    private async send(row: ClaimedCancelRequest): Promise<ApprovalsOutcome> {
        try {
            const response = await this.client.createApproval(row.requestBody, row.idempotencyKey);
            return mapResponse(response.status, response.body);
        } catch (error) {
            const text =
                error instanceof ApprovalsClientError
                    ? `${error.kind}: ${error.message}`
                    : 'unexpected error while sending';
            Logger.warn(
                `Plan cancellation request ${row.idempotencyKey} not delivered: ${text}`,
                loggerCtx,
            );
            return { kind: 'retry', httpStatus: null, error: text };
        }
    }

    private async record(
        ctx: RequestContext,
        row: ClaimedCancelRequest,
        plan: Plan,
    ): Promise<void> {
        const [found] = await ctxQuery<Array<{ planId: number }>>(
            this.connection,
            ctx,
            `SELECT "planId" FROM sales_plan_cancellation WHERE id = $1`,
            [row.cancellationId],
        );
        await withAggregateLock(this.connection, ctx, planLockKey(found.planId), async txCtx => {
            const updated = await ctxQuery<Array<{ id: number }>>(
                this.connection,
                txCtx,
                `WITH upd AS (UPDATE external_plan_cancel_request
                    SET status = $2, "approvalId" = COALESCE($3, "approvalId"), "httpStatus" = $4,
                        "lastError" = $5, "retryCount" = $6, "nextRetryAt" = $7, "firstFailedAt" = $8,
                        "sentAt" = CASE WHEN $9 THEN now() ELSE "sentAt" END,
                        "outcome" = CASE WHEN $10::text IS NULL THEN "outcome" ELSE $10 END,
                        "completedAt" = CASE WHEN $10::text IS NULL THEN "completedAt" ELSE now() END,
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
                    plan.status === 'completed' ? plan.decision : null,
                ],
            );
            if (updated.length === 0 || !plan.decision) return;
            const reason = failureDetail(plan.httpStatus, plan.lastError ?? '');
            if (plan.status === 'failed') {
                Logger.warn(
                    `Plan cancellation ${row.cancellationId} returned: ${reason}`,
                    loggerCtx,
                );
            }
            await this.cancellations.applyDecision(txCtx, {
                cancellationId: row.cancellationId,
                revision: row.documentVersion,
                outcome: plan.decision,
                comment: plan.status === 'failed' ? reason : null,
                decidedBy:
                    plan.status === 'failed'
                        ? 'external-approvals: request failed'
                        : 'external-approvals: not required',
                auto: plan.status !== 'failed',
            });
        });
    }
}
