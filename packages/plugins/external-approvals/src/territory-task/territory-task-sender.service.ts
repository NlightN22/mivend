import { Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { ApprovalsClient } from '../approvals.client';
import { ApprovalsClientError } from '../approvals-errors';
import { EXCHANGE_STUCK_KIND } from '../exchange-stuck/exchange-stuck-body';
import { loggerCtx } from '../types';
import { territoryTaskLockKey } from './episode-queue';
import { RANGE_GAIN_TASK_KIND } from './range-gain-body';
import { RangeGainTaskPlannerService } from './range-gain-planner.service';
import { TerritoryTaskPlannerService } from './territory-task-planner.service';
import { mapTaskResponse, planRecord } from './territory-task-response';
import type { ClaimedEpisode, RecordPlan, TaskSendResult } from './territory-task-response';

const BATCH_SIZE = 10;
const LEASE_MS = 5 * 60_000;

// Claim and record are two short transactions; the HTTP call happens between them with no lock held.
@Injectable()
export class TerritoryTaskSenderService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly client: ApprovalsClient,
        private readonly planner: TerritoryTaskPlannerService,
        private readonly gainPlanner: RangeGainTaskPlannerService,
        private readonly requestContextService: RequestContextService,
    ) {}

    async processDue(): Promise<{ claimed: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const rows = await this.claimDue(ctx, new Date());
        for (const row of rows) {
            const plan = planRecord(row, await this.send(row), new Date());
            const recorded = await this.record(ctx, row, plan);
            if (recorded && plan.replan) await this.replan(ctx, row);
        }
        return { claimed: rows.length };
    }

    private async replan(ctx: RequestContext, row: ClaimedEpisode): Promise<boolean> {
        if (row.taskKind === EXCHANGE_STUCK_KIND) return false;
        return row.taskKind === RANGE_GAIN_TASK_KIND
            ? this.gainPlanner.planOne(ctx, row.subjectErpId)
            : this.planner.planOne(ctx, { kind: row.subjectKind, id: row.subjectErpId });
    }

    private claimDue(ctx: RequestContext, now: Date): Promise<ClaimedEpisode[]> {
        return this.connection.withTransaction(ctx, txCtx =>
            ctxQuery<ClaimedEpisode[]>(
                this.connection,
                txCtx,
                `WITH due AS (
                    SELECT id FROM external_territory_task_episode
                     WHERE "sendStatus" IN ('queued', 'sent') AND "nextRetryAt" <= $1
                     ORDER BY "nextRetryAt" ASC LIMIT ${BATCH_SIZE} FOR UPDATE SKIP LOCKED),
                 claimed AS (
                 UPDATE external_territory_task_episode r
                    SET "sendStatus" = 'sent', "nextRetryAt" = $2, "updatedAt" = now()
                   FROM due WHERE r.id = due.id
                 RETURNING r.id, r."taskKind", r."subjectErpId", r."subjectKind", r.revision, r."idempotencyKey", r."pendingBody",
                           r."pendingHash", r."pendingCloses", r."retryCount", r."firstFailedAt")
                 SELECT * FROM claimed`,
                [now, new Date(now.getTime() + LEASE_MS)],
            ),
        );
    }

    private async send(row: ClaimedEpisode): Promise<TaskSendResult> {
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
            Logger.warn(`Territory task ${row.idempotencyKey} not delivered: ${text}`, loggerCtx);
            return { kind: 'retry', httpStatus: null, error: text };
        }
    }

    // False when the row no longer awaits this answer (closed or replaced meanwhile); the answer is then dropped.
    private record(ctx: RequestContext, row: ClaimedEpisode, plan: RecordPlan): Promise<boolean> {
        return withAggregateLock(
            this.connection,
            ctx,
            territoryTaskLockKey(row.subjectErpId, row.taskKind),
            async txCtx => {
                const updated = await ctxQuery<Array<{ id: number }>>(
                    this.connection,
                    txCtx,
                    `WITH upd AS (UPDATE external_territory_task_episode
                        SET "sendStatus" = $3, status = $4, "closedOutcome" = $5,
                            "ackedHash" = COALESCE($6, "ackedHash"),
                            "pendingBody" = CASE WHEN $7 THEN NULL ELSE "pendingBody" END,
                            "pendingHash" = CASE WHEN $7 THEN NULL ELSE "pendingHash" END,
                            "pendingCloses" = CASE WHEN $7 THEN false ELSE "pendingCloses" END,
                            "httpStatus" = $8, "lastError" = $9, "retryCount" = $10,
                            "nextRetryAt" = $11, "firstFailedAt" = $12,
                            "lastSentAt" = CASE WHEN $13 THEN now() ELSE "lastSentAt" END,
                            "updatedAt" = now()
                      WHERE id = $1 AND revision = $2 AND "sendStatus" = 'sent' AND status = 'open'
                      RETURNING id) SELECT id FROM upd`,
                    [
                        row.id,
                        row.revision,
                        plan.sendStatus,
                        plan.status,
                        plan.closedOutcome,
                        plan.ackedHash,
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
                        `Territory task ${row.subjectErpId} rev ${row.revision} failed: ${plan.lastError}`,
                        loggerCtx,
                    );
                }
                return updated.length > 0;
            },
        );
    }
}
