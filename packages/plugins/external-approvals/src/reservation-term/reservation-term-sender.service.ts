import { Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ReservationTermApplyService } from '@mivend/plugin-reservation';
import { ctxQuery } from 'shared';

import { ApprovalsClient } from '../approvals.client';
import { ApprovalsClientError } from '../approvals-errors';
import { failureDetail } from '../outcome-plan';
import { planPlanOutcome } from '../plan/plan-request-sender.service';
import { mapResponse } from '../response-mapping';
import type { ApprovalsOutcome } from '../response-mapping';
import { loggerCtx } from '../types';
import { capRefusal, failureCodeOf } from './reservation-term-rejection';

const BATCH_SIZE = 10;
const LEASE_MS = 5 * 60_000;

interface ClaimedTermRequest {
    id: number;
    termRequestId: number;
    documentVersion: number;
    idempotencyKey: string;
    requestBody: Record<string, unknown>;
    retryCount: number;
    firstFailedAt: Date | null;
}

type Plan = ReturnType<typeof planPlanOutcome>;

// Claim and record are two short transactions; the HTTP call happens between them with no lock held.
@Injectable()
export class ReservationTermSenderService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly client: ApprovalsClient,
        private readonly terms: ReservationTermApplyService,
        private readonly requestContextService: RequestContextService,
    ) {}

    async processDue(): Promise<{ claimed: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const rows = await this.claimDue(ctx, new Date());
        for (const row of rows) {
            const { outcome, capText } = await this.send(row);
            const plan = planPlanOutcome(row, outcome, new Date());
            await this.record(ctx, row, plan, capText);
        }
        return { claimed: rows.length };
    }

    private claimDue(ctx: RequestContext, now: Date): Promise<ClaimedTermRequest[]> {
        return this.connection.withTransaction(ctx, txCtx =>
            ctxQuery<ClaimedTermRequest[]>(
                this.connection,
                txCtx,
                `WITH due AS (
                    SELECT id FROM external_reservation_approval_request
                     WHERE status IN ('queued', 'sent') AND "nextRetryAt" <= $1 AND "cancelKey" IS NULL
                     ORDER BY "nextRetryAt" ASC LIMIT ${BATCH_SIZE} FOR UPDATE SKIP LOCKED),
                 claimed AS (
                 UPDATE external_reservation_approval_request r
                    SET status = 'sent', "nextRetryAt" = $2, "updatedAt" = now()
                   FROM due WHERE r.id = due.id
                 RETURNING r.id, r."termRequestId", r."documentVersion", r."idempotencyKey",
                           r."requestBody", r."retryCount", r."firstFailedAt")
                 SELECT * FROM claimed`,
                [now, new Date(now.getTime() + LEASE_MS)],
            ),
        );
    }

    private async send(
        row: ClaimedTermRequest,
    ): Promise<{ outcome: ApprovalsOutcome; capText: string | null }> {
        try {
            const response = await this.client.createApproval(row.requestBody, row.idempotencyKey);
            return {
                outcome: mapResponse(response.status, response.body),
                capText: capRefusal(response.status, response.body),
            };
        } catch (error) {
            const text =
                error instanceof ApprovalsClientError
                    ? `${error.kind}: ${error.message}`
                    : 'unexpected error while sending';
            Logger.warn(
                `Reservation term approval request ${row.idempotencyKey} not delivered: ${text}`,
                loggerCtx,
            );
            return { outcome: { kind: 'retry', httpStatus: null, error: text }, capText: null };
        }
    }

    private record(
        ctx: RequestContext,
        row: ClaimedTermRequest,
        plan: Plan,
        capText: string | null,
    ): Promise<void> {
        return this.terms.withRequestLock(ctx, row.termRequestId, async txCtx => {
            const updated = await ctxQuery<Array<{ id: number }>>(
                this.connection,
                txCtx,
                `WITH upd AS (UPDATE external_reservation_approval_request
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
            const failed = plan.status === 'failed';
            const reason = failed
                ? (capText ?? failureDetail(plan.httpStatus, plan.lastError ?? ''))
                : null;
            if (failed) {
                Logger.warn(
                    `Reservation term request ${row.termRequestId} failed: ${reason}`,
                    loggerCtx,
                );
            }
            await this.terms.applyDecision(txCtx, {
                requestId: row.termRequestId,
                version: row.documentVersion,
                outcome: failed ? 'failed' : 'approved',
                comment: reason,
                failureCode: failed ? failureCodeOf(capText, plan.httpStatus) : null,
                approvalId: plan.approvalId,
            });
        });
    }
}
