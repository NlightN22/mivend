import { Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { ApprovalsClient } from '../approvals.client';
import { ApprovalsClientError } from '../approvals-errors';
import { mapTaskResponse, planRecord } from '../territory-task/territory-task-response';
import type {
    ClaimedEpisode,
    RecordPlan,
    TaskSendResult,
} from '../territory-task/territory-task-response';
import { loggerCtx } from '../types';
import { commitmentDecisionLockKey } from './commitment-decision-body';

const BATCH_SIZE = 10;
const LEASE_MS = 5 * 60_000;

type ClaimedTask = ClaimedEpisode & { commitmentUuid: string };

// Claim and record are two short transactions; the HTTP call happens between them with no lock held.
@Injectable()
export class CommitmentDecisionSenderService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly client: ApprovalsClient,
        private readonly requestContextService: RequestContextService,
    ) {}

    async processDue(): Promise<{ claimed: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const rows = await this.claimDue(ctx, new Date());
        for (const row of rows) {
            await this.record(ctx, row, planRecord(row, await this.send(row), new Date()));
        }
        return { claimed: rows.length };
    }

    private claimDue(ctx: RequestContext, now: Date): Promise<ClaimedTask[]> {
        return this.connection.withTransaction(ctx, txCtx =>
            ctxQuery<ClaimedTask[]>(
                this.connection,
                txCtx,
                `WITH due AS (
                    SELECT id FROM external_commitment_decision_task
                     WHERE "sendStatus" IN ('queued', 'sent') AND "nextRetryAt" <= $1
                     ORDER BY "nextRetryAt" ASC LIMIT ${BATCH_SIZE} FOR UPDATE SKIP LOCKED),
                 claimed AS (
                 UPDATE external_commitment_decision_task r
                    SET "sendStatus" = 'sent', "nextRetryAt" = $2, "updatedAt" = now()
                   FROM due WHERE r.id = due.id
                 RETURNING r.id, r."ownerErpId" AS "subjectErpId", 'assignee' AS "subjectKind", r."commitmentUuid",
                           r.revision, r."idempotencyKey", r."pendingBody", r."pendingHash", r."pendingCloses",
                           r."retryCount", r."firstFailedAt")
                 SELECT * FROM claimed`,
                [now, new Date(now.getTime() + LEASE_MS)],
            ),
        );
    }

    private async send(row: ClaimedTask): Promise<TaskSendResult> {
        try {
            const response = await this.client.createActionTask(
                row.pendingBody,
                row.idempotencyKey,
            );
            return mapTaskResponse(response.status, response.body);
        } catch (error) {
            const text =
                error instanceof ApprovalsClientError
                    ? `${error.kind}: ${error.message}`
                    : 'unexpected error while sending';
            Logger.warn(
                `Commitment decision task ${row.idempotencyKey} not delivered: ${text}`,
                loggerCtx,
            );
            return { kind: 'retry', httpStatus: null, error: text };
        }
    }

    // False when the row no longer awaits this answer; the answer is then dropped.
    private record(ctx: RequestContext, row: ClaimedTask, plan: RecordPlan): Promise<boolean> {
        return withAggregateLock(
            this.connection,
            ctx,
            commitmentDecisionLockKey(row.commitmentUuid),
            async txCtx => {
                const updated = await ctxQuery<Array<{ id: number }>>(
                    this.connection,
                    txCtx,
                    `WITH upd AS (UPDATE external_commitment_decision_task
                        SET "sendStatus" = $3, status = $4, "closedOutcome" = $5,
                            "pendingBody" = CASE WHEN $6 THEN NULL ELSE "pendingBody" END,
                            "pendingCloses" = CASE WHEN $6 THEN false ELSE "pendingCloses" END,
                            "httpStatus" = $7, "lastError" = $8, "retryCount" = $9,
                            "nextRetryAt" = $10, "firstFailedAt" = $11,
                            "lastSentAt" = CASE WHEN $12 THEN now() ELSE "lastSentAt" END,
                            "updatedAt" = now()
                      WHERE id = $1 AND revision = $2 AND "sendStatus" = 'sent' AND status = 'open'
                      RETURNING id) SELECT id FROM upd`,
                    [
                        row.id,
                        row.revision,
                        plan.sendStatus,
                        plan.status,
                        plan.closedOutcome,
                        plan.clearPending,
                        plan.httpStatus,
                        plan.lastError,
                        plan.retryCount,
                        plan.nextRetryAt,
                        plan.firstFailedAt,
                        plan.sent,
                    ],
                );
                if (updated.length > 0 && plan.sendStatus === 'failed') {
                    Logger.error(
                        `Commitment decision task ${row.commitmentUuid} rev ${row.revision} failed: ${plan.lastError}`,
                        loggerCtx,
                    );
                }
                return updated.length > 0;
            },
        );
    }
}
