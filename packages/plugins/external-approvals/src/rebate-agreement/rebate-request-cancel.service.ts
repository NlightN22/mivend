import { Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

import { ApprovalsClient } from '../approvals.client';
import { ApprovalsClientError } from '../approvals-errors';
import { mapCancelResponse, planCancel } from '../cancel-plan';
import type { CancelOutcome } from '../cancel-plan';
import { loggerCtx } from '../types';

const BATCH_SIZE = 10;
const LEASE_MS = 5 * 60_000;
export const WITHDRAW_REASON = 'Withdrawn by the manager';

interface Claimed {
    id: number;
    approvalId: string;
    cancelKey: string;
    cancelReason: string;
    cancelRequestedAt: Date;
    cancelRetryCount: number;
}

// Withdrawal of a request in the rebate outbox: the intent is written with the document, the HTTP call happens later.
@Injectable()
export class RebateRequestCancelService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly client: ApprovalsClient,
        private readonly requestContextService: RequestContextService,
    ) {}

    // Only a row never attempted ends here. After a timed-out send it may exist in the service: it is resent
    // under the same idempotency key and cancelled once it has an id.
    async markOpen(ctx: RequestContext, documentUuid: string): Promise<void> {
        const unsent = `(status = 'queued' AND "retryCount" = 0)`;
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_rebate_agreement_approval_request
                SET "cancelKey" = gen_random_uuid(), "cancelReason" = $2, "cancelRequestedAt" = now(),
                    "cancelNextRetryAt" = CASE WHEN ${unsent} THEN NULL ELSE now() END,
                    "cancelledAt" = CASE WHEN ${unsent} THEN now() END,
                    outcome = CASE WHEN ${unsent} THEN 'cancelled' ELSE outcome END,
                    "completedAt" = CASE WHEN ${unsent} THEN now() ELSE "completedAt" END,
                    "nextRetryAt" = CASE WHEN ${unsent} THEN NULL ELSE "nextRetryAt" END,
                    status = CASE WHEN ${unsent} THEN 'completed' ELSE status END,
                    "updatedAt" = now()
              WHERE "documentUuid" = $1 AND status IN ('queued', 'sent', 'accepted') AND "cancelKey" IS NULL`,
            [documentUuid, WITHDRAW_REASON],
        );
    }

    async processDue(): Promise<{ cancelClaimed: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const rows = await this.claimDue(ctx, new Date());
        for (const row of rows) {
            const plan = planCancel(row, await this.send(row), new Date());
            if (plan.error && !plan.done) {
                Logger.warn(`Cancel of approval ${row.approvalId}: ${plan.error}`, loggerCtx);
            }
            await this.record(ctx, row, plan);
        }
        return { cancelClaimed: rows.length };
    }

    private claimDue(ctx: RequestContext, now: Date): Promise<Claimed[]> {
        return this.connection.withTransaction(ctx, txCtx =>
            ctxQuery<Claimed[]>(
                this.connection,
                txCtx,
                `WITH due AS (
                    SELECT id FROM external_rebate_agreement_approval_request
                     WHERE "cancelKey" IS NOT NULL AND "cancelledAt" IS NULL AND "approvalId" IS NOT NULL
                       AND status = 'accepted' AND "cancelNextRetryAt" <= $1
                     ORDER BY "cancelNextRetryAt" ASC LIMIT ${BATCH_SIZE} FOR UPDATE SKIP LOCKED),
                 claimed AS (UPDATE external_rebate_agreement_approval_request r
                    SET "cancelNextRetryAt" = $2, "updatedAt" = now()
                   FROM due WHERE r.id = due.id
                 RETURNING r.id, r."approvalId", r."cancelKey", r."cancelReason", r."cancelRequestedAt",
                           r."cancelRetryCount")
                 SELECT * FROM claimed`,
                [now, new Date(now.getTime() + LEASE_MS)],
            ),
        );
    }

    private async send(row: Claimed): Promise<CancelOutcome> {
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

    // A result event that completed the row first keeps its own outcome.
    private async record(
        ctx: RequestContext,
        row: Claimed,
        plan: ReturnType<typeof planCancel>,
    ): Promise<void> {
        const cancelled = plan.done && plan.finishedOutcome === null;
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_rebate_agreement_approval_request
                SET "cancelledAt" = CASE WHEN $2 THEN now() END,
                    "cancelRetryCount" = $4, "cancelNextRetryAt" = $5, "cancelError" = $6,
                    outcome = CASE WHEN $3 AND status = 'accepted' THEN 'cancelled' ELSE outcome END,
                    "completedAt" = CASE WHEN $3 AND status = 'accepted' THEN now() ELSE "completedAt" END,
                    status = CASE WHEN $3 AND status = 'accepted' THEN 'completed' ELSE status END,
                    "updatedAt" = now()
              WHERE id = $1 AND "cancelledAt" IS NULL`,
            [
                row.id,
                plan.done,
                cancelled,
                plan.retryCount,
                plan.nextRetryAt,
                plan.finishedOutcome ? `already finished: ${plan.finishedOutcome}` : plan.error,
            ],
        );
    }
}
