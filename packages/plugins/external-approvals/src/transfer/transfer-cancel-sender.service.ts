import { Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

import { ApprovalsClient } from '../approvals.client';
import { ApprovalsClientError } from '../approvals-errors';
import { loggerCtx } from '../types';

const BATCH_SIZE = 10;
const LEASE_MS = 60_000;
const MAX_ATTEMPTS = 100;
const CANCEL_REASON = 'Cancelled by the author in the source system';
// 200 cancelled, 409 already decided, 404 unknown: the request is off the open list either way.
const RETRYABLE_CLIENT_STATUSES = new Set([401, 408, 425, 429]);

interface ClaimedCancel {
    id: number;
    approvalId: string;
    cancelKey: string;
    cancelAttempts: number;
}

// Calls the cancel endpoint for withdrawn requests whose approval id is known; the call repeats until it is answered.
@Injectable()
export class TransferCancelSenderService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly client: ApprovalsClient,
        private readonly requestContextService: RequestContextService,
    ) {}

    async processDue(): Promise<{ claimed: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const rows = await this.claim(ctx, new Date());
        for (const row of rows) await this.settle(ctx, row, await this.send(row));
        return { claimed: rows.length };
    }

    private claim(ctx: RequestContext, now: Date): Promise<ClaimedCancel[]> {
        return this.connection.withTransaction(ctx, txCtx =>
            ctxQuery<ClaimedCancel[]>(
                this.connection,
                txCtx,
                `WITH due AS (
                    SELECT id FROM external_transfer_approval_request
                     WHERE "cancelRequestedAt" IS NOT NULL AND "cancelSentAt" IS NULL
                       AND "approvalId" IS NOT NULL AND "cancelNextAt" <= $1
                     ORDER BY "cancelNextAt" ASC LIMIT ${BATCH_SIZE} FOR UPDATE SKIP LOCKED),
                 claimed AS (
                 UPDATE external_transfer_approval_request r
                    SET "cancelNextAt" = $2, "updatedAt" = now()
                   FROM due WHERE r.id = due.id
                 RETURNING r.id, r."approvalId", r."cancelKey", r."cancelAttempts")
                 SELECT * FROM claimed`,
                [now, new Date(now.getTime() + LEASE_MS)],
            ),
        );
    }

    private async send(row: ClaimedCancel): Promise<number | null> {
        try {
            const response = await this.client.cancelApproval(
                row.approvalId,
                CANCEL_REASON,
                row.cancelKey,
            );
            return response.status;
        } catch (error) {
            const kind = error instanceof ApprovalsClientError ? error.kind : 'unexpected';
            Logger.warn(`Cancel of approval ${row.approvalId} not delivered: ${kind}`, loggerCtx);
            return null;
        }
    }

    private async settle(
        ctx: RequestContext,
        row: ClaimedCancel,
        status: number | null,
    ): Promise<void> {
        const attempts = row.cancelAttempts + 1;
        const retryable = status === null || status >= 500 || RETRYABLE_CLIENT_STATUSES.has(status);
        const done = !retryable;
        const giveUp = !done && attempts >= MAX_ATTEMPTS;
        if (giveUp)
            Logger.error(`Giving up cancelling approval ${row.approvalId}`, undefined, loggerCtx);
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_transfer_approval_request
                SET "cancelAttempts" = $2, "cancelSentAt" = CASE WHEN $3 THEN now() ELSE NULL END,
                    "cancelNextAt" = now() + interval '1 minute',
                    "lastError" = CASE WHEN $4::int IS NULL OR $4::int = 200 THEN "lastError" ELSE 'cancel: HTTP ' || $4 END,
                    "updatedAt" = now()
              WHERE id = $1`,
            [row.id, attempts, done || giveUp, status],
        );
    }
}
