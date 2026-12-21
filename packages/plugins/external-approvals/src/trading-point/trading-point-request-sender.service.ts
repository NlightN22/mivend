import { Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { TradingPointDecisionService } from '@mivend/plugin-counterparty';
import { ctxQuery } from 'shared';

import { ApprovalsClient } from '../approvals.client';
import { ApprovalsClientError } from '../approvals-errors';
import { planPlanOutcome } from '../plan/plan-request-sender.service';
import { mapResponse } from '../response-mapping';
import type { ApprovalsOutcome } from '../response-mapping';
import { loggerCtx } from '../types';

const BATCH_SIZE = 10;
const LEASE_MS = 5 * 60_000;
const CANCEL_REASON = 'Superseded in the source system';
const RETRYABLE_CLIENT_STATUSES = new Set([401, 408, 425, 429]);
const MAX_CANCEL_ATTEMPTS = 100;

interface Claimed {
    id: number;
    changeId: number;
    idempotencyKey: string;
    requestBody: Record<string, unknown>;
    retryCount: number;
    firstFailedAt: Date | null;
}

interface ClaimedCancel {
    id: number;
    approvalId: string;
    idempotencyKey: string;
    cancelAttempts: number;
}

type Plan = ReturnType<typeof planPlanOutcome>;

// Claim and record are two short transactions; the HTTP call happens between them with no lock held.
@Injectable()
export class TradingPointRequestSenderService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly client: ApprovalsClient,
        private readonly decisions: TradingPointDecisionService,
        private readonly requestContextService: RequestContextService,
    ) {}

    async processDue(): Promise<{ claimed: number; cancelled: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const rows = await this.claimDue(ctx, new Date());
        for (const row of rows) {
            try {
                const plan = planPlanOutcome(row, await this.send(row), new Date());
                await this.record(ctx, row, plan);
            } catch (error) {
                Logger.error(`Trading point request ${row.id} failed: ${String(error)}`, loggerCtx);
            }
        }
        const cancels = await this.claimCancels(ctx, new Date());
        for (const row of cancels) {
            await this.cancel(ctx, row).catch(error =>
                Logger.error(`Cancel of request ${row.id} failed: ${String(error)}`, loggerCtx),
            );
        }
        return { claimed: rows.length, cancelled: cancels.length };
    }

    private claimDue(ctx: RequestContext, now: Date): Promise<Claimed[]> {
        return this.connection.withTransaction(ctx, txCtx =>
            ctxQuery<Claimed[]>(
                this.connection,
                txCtx,
                `WITH due AS (
                    SELECT id FROM external_trading_point_approval_request
                     WHERE status IN ('queued', 'sent') AND "nextRetryAt" <= $1
                     ORDER BY "nextRetryAt" ASC LIMIT ${BATCH_SIZE} FOR UPDATE SKIP LOCKED),
                 claimed AS (
                 UPDATE external_trading_point_approval_request r
                    SET status = 'sent', "nextRetryAt" = $2, "updatedAt" = now()
                   FROM due WHERE r.id = due.id
                 RETURNING r.id, r."changeId", r."idempotencyKey", r."requestBody",
                           r."retryCount", r."firstFailedAt")
                 SELECT * FROM claimed`,
                [now, new Date(now.getTime() + LEASE_MS)],
            ),
        );
    }

    private async send(row: Claimed): Promise<ApprovalsOutcome> {
        try {
            const response = await this.client.createApproval(row.requestBody, row.idempotencyKey);
            return mapResponse(response.status, response.body);
        } catch (error) {
            const text =
                error instanceof ApprovalsClientError
                    ? `${error.kind}: ${error.message}`
                    : 'unexpected error while sending';
            Logger.warn(`Trading point request ${row.id} not delivered: ${text}`, loggerCtx);
            return { kind: 'retry', httpStatus: null, error: text };
        }
    }

    private record(ctx: RequestContext, row: Claimed, plan: Plan): Promise<void> {
        return this.decisions.withChangeLock(ctx, row.changeId, async txCtx => {
            const updated = await ctxQuery<Array<{ id: number }>>(
                this.connection,
                txCtx,
                `WITH upd AS (UPDATE external_trading_point_approval_request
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
            if (plan.status === 'failed') {
                Logger.warn(
                    `Trading point request ${row.id} refused: ${plan.lastError}`,
                    loggerCtx,
                );
            }
            // Only a real decision closes the change; a refused send leaves it pending.
            if (updated.length === 0 || plan.status !== 'completed' || !plan.decision) return;
            await this.decisions.decide(txCtx, {
                changeId: row.changeId,
                approved: plan.decision === 'approved',
            });
        });
    }

    private claimCancels(ctx: RequestContext, now: Date): Promise<ClaimedCancel[]> {
        return this.connection.withTransaction(ctx, txCtx =>
            ctxQuery<ClaimedCancel[]>(
                this.connection,
                txCtx,
                `WITH due AS (
                    SELECT r.id FROM external_trading_point_approval_request r
                      JOIN trading_point_change ch ON ch.id = r."changeId"
                     WHERE ch.status <> 'pending' AND r.status <> 'completed'
                       AND r."approvalId" IS NOT NULL AND r."cancelSentAt" IS NULL
                       AND COALESCE(r."cancelNextAt", $1) <= $1
                     ORDER BY r.id LIMIT ${BATCH_SIZE} FOR UPDATE OF r SKIP LOCKED),
                 claimed AS (
                 UPDATE external_trading_point_approval_request r
                    SET "cancelNextAt" = $2, "cancelAttempts" = r."cancelAttempts" + 1, "updatedAt" = now()
                   FROM due WHERE r.id = due.id
                 RETURNING r.id, r."approvalId", r."idempotencyKey", r."cancelAttempts")
                 SELECT * FROM claimed`,
                [now, new Date(now.getTime() + LEASE_MS)],
            ),
        );
    }

    private async cancel(ctx: RequestContext, row: ClaimedCancel): Promise<void> {
        let status: number | null = null;
        try {
            const response = await this.client.cancelApproval(
                row.approvalId,
                CANCEL_REASON,
                `cancel-${row.idempotencyKey}`,
            );
            status = response.status;
        } catch (error) {
            const kind = error instanceof ApprovalsClientError ? error.kind : 'unexpected';
            Logger.warn(`Cancel of approval ${row.approvalId} not delivered: ${kind}`, loggerCtx);
        }
        const retryable = status === null || status >= 500 || RETRYABLE_CLIENT_STATUSES.has(status);
        if (retryable && row.cancelAttempts < MAX_CANCEL_ATTEMPTS) return;
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_trading_point_approval_request
                SET "cancelSentAt" = now(), "updatedAt" = now() WHERE id = $1`,
            [row.id],
        );
    }
}
