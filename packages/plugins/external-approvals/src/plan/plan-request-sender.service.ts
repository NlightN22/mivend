import { Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { SalesPlanPartDecisionService, planLockKey } from '@mivend/plugin-sales-planning';
import { ctxQuery, withAggregateLock } from 'shared';

import { ApprovalsClient } from '../approvals.client';
import { ApprovalsClientError } from '../approvals-errors';
import { failureDetail } from '../outcome-plan';
import { mapResponse } from '../response-mapping';
import type { ApprovalsOutcome } from '../response-mapping';
import { decideRetry } from '../retry-policy';
import { loggerCtx } from '../types';

const BATCH_SIZE = 10;
const LEASE_MS = 5 * 60_000;

interface ClaimedPlanRequest {
    id: number;
    partId: number;
    partRevision: number;
    idempotencyKey: string;
    requestBody: Record<string, unknown>;
    retryCount: number;
    firstFailedAt: Date | null;
}

interface Plan {
    status: 'queued' | 'accepted' | 'failed' | 'completed';
    approvalId: string | null;
    httpStatus: number | null;
    lastError: string | null;
    retryCount: number;
    nextRetryAt: Date | null;
    firstFailedAt: Date | null;
    sent: boolean;
    decision: 'approved' | 'returned' | null;
}

export function planPlanOutcome(
    row: Pick<ClaimedPlanRequest, 'retryCount' | 'firstFailedAt'>,
    outcome: ApprovalsOutcome,
    now: Date,
    random: () => number = Math.random,
): Plan {
    const base: Plan = {
        status: 'accepted',
        approvalId: null,
        httpStatus: null,
        lastError: null,
        retryCount: row.retryCount,
        nextRetryAt: null,
        firstFailedAt: row.firstFailedAt,
        sent: false,
        decision: null,
    };
    if (outcome.kind === 'accepted') return { ...base, approvalId: outcome.approvalId, sent: true };
    if (outcome.kind === 'not-required') {
        return {
            ...base,
            status: 'completed',
            approvalId: outcome.approvalId,
            sent: true,
            decision: 'approved',
        };
    }
    const httpStatus =
        outcome.kind === 'terminal' || outcome.kind === 'retry' ? outcome.httpStatus : null;
    const failed: Plan = {
        ...base,
        status: 'failed',
        httpStatus,
        lastError: outcome.error,
        decision: 'returned',
    };
    if (outcome.kind === 'terminal') return failed;
    const firstFailedAt = row.firstFailedAt ?? now;
    const decision = decideRetry(now, firstFailedAt, row.retryCount + 1, random);
    if (decision.give === 'up') return { ...failed, retryCount: row.retryCount + 1, firstFailedAt };
    return {
        ...base,
        status: 'queued',
        httpStatus,
        lastError: outcome.error,
        retryCount: row.retryCount + 1,
        nextRetryAt: decision.nextRetryAt,
        firstFailedAt,
    };
}

// Claim and record are two short transactions; the HTTP call happens between them with no lock held.
@Injectable()
export class PlanRequestSenderService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly client: ApprovalsClient,
        private readonly parts: SalesPlanPartDecisionService,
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

    private claimDue(ctx: RequestContext, now: Date): Promise<ClaimedPlanRequest[]> {
        return this.connection.withTransaction(ctx, txCtx =>
            ctxQuery<ClaimedPlanRequest[]>(
                this.connection,
                txCtx,
                `WITH due AS (
                    SELECT id FROM external_plan_approval_request
                     WHERE status IN ('queued', 'sent') AND "nextRetryAt" <= $1
                     ORDER BY "nextRetryAt" ASC LIMIT ${BATCH_SIZE} FOR UPDATE SKIP LOCKED),
                 claimed AS (
                 UPDATE external_plan_approval_request r
                    SET status = 'sent', "nextRetryAt" = $2, "updatedAt" = now()
                   FROM due WHERE r.id = due.id
                 RETURNING r.id, r."partId", r."partRevision", r."idempotencyKey",
                           r."requestBody", r."retryCount", r."firstFailedAt")
                 SELECT * FROM claimed`,
                [now, new Date(now.getTime() + LEASE_MS)],
            ),
        );
    }

    private async send(row: ClaimedPlanRequest): Promise<ApprovalsOutcome> {
        try {
            const response = await this.client.createApproval(row.requestBody, row.idempotencyKey);
            return mapResponse(response.status, response.body);
        } catch (error) {
            const text =
                error instanceof ApprovalsClientError
                    ? `${error.kind}: ${error.message}`
                    : 'unexpected error while sending';
            Logger.warn(
                `Plan approval request ${row.idempotencyKey} not delivered: ${text}`,
                loggerCtx,
            );
            return { kind: 'retry', httpStatus: null, error: text };
        }
    }

    private async record(ctx: RequestContext, row: ClaimedPlanRequest, plan: Plan): Promise<void> {
        const [version] = await ctxQuery<Array<{ planId: number }>>(
            this.connection,
            ctx,
            `SELECT "planId" FROM sales_plan_part WHERE id = $1`,
            [row.partId],
        );
        await withAggregateLock(this.connection, ctx, planLockKey(version.planId), async txCtx => {
            const updated = await ctxQuery<Array<{ id: number }>>(
                this.connection,
                txCtx,
                `WITH upd AS (UPDATE external_plan_approval_request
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
                Logger.warn(`Plan part ${row.partId} returned: ${reason}`, loggerCtx);
            }
            await this.parts.applyDecision(txCtx, {
                partId: row.partId,
                revision: row.partRevision,
                outcome: plan.decision,
                comment: plan.status === 'failed' ? reason : null,
                decidedBy:
                    plan.status === 'failed'
                        ? 'external-approvals: request failed'
                        : 'external-approvals: not required',
            });
        });
    }
}
