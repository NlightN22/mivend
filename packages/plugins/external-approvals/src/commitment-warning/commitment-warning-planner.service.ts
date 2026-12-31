import { Inject, Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { localIsoDay } from '@mivend/plugin-counterparty';
import { ctxQuery, withAggregateLock } from 'shared';

import { isRejectedBodyStatus } from '../response-mapping';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import {
    buildCommitmentWarningBody,
    type CommitmentWarningBody,
    buildCommitmentWarningCloseBody,
    commitmentWarningKey,
    commitmentWarningLockKey,
    shortfallPercent,
    warningIdempotencyKey,
} from './commitment-warning-body';
import {
    CommitmentWarningFactsService,
    type WarningCommitmentFacts,
} from './commitment-warning-facts.service';
import { forecastCondition, planWarning, type WarningTaskState } from './commitment-warning-plan';

interface TaskRow {
    id: number;
    businessKey: string;
    periodEnd: string;
    documentUrl: string;
    ownerErpId: string;
    revision: number;
    status: 'open' | 'closed';
    sendStatus: WarningTaskState['sendStatus'];
    sentPercent: string;
    httpStatus: number | null;
    retryCount: number;
    plannerRequeues: number;
    lastSentAt: Date | null;
    failedForMs: string;
}

const LATEST_SQL = `SELECT id, "businessKey", "periodEnd"::text AS "periodEnd", "documentUrl", "ownerErpId", revision, status,
    "sendStatus", "sentPercent"::text AS "sentPercent", "httpStatus", "retryCount", "plannerRequeues", "lastSentAt",
    (extract(epoch FROM now() - "updatedAt") * 1000)::bigint AS "failedForMs"
    FROM external_commitment_warning_task WHERE "commitmentUuid" = $1 ORDER BY id DESC LIMIT 1`;

const QUEUE_NEXT = `"sendStatus" = 'queued', "nextRetryAt" = now(), "retryCount" = 0, "firstFailedAt" = NULL,
    "lastError" = NULL, "httpStatus" = NULL`;

// Decides under the commitment lock and only queues the request; the sender calls Work with no lock held.
@Injectable()
export class CommitmentWarningPlannerService {
    private readonly warned = new Set<string>();

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: CommitmentWarningFactsService,
        private readonly requestContextService: RequestContextService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async planAll(now: Date = new Date()): Promise<{ commitments: number; queued: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const today = localIsoDay(now);
        const uuids = (await this.facts.candidateUuids(ctx, today)).map(row => row.uuid);
        let queued = 0;
        const failures: string[] = [];
        for (const uuid of uuids) {
            try {
                if (await this.reconcile(ctx, uuid, today)) queued += 1;
            } catch (error) {
                const text = error instanceof Error ? error.message : String(error);
                Logger.error(`Commitment warning planning failed for ${uuid}: ${text}`, loggerCtx);
                failures.push(uuid);
            }
        }
        if (failures.length > 0) {
            throw new Error(
                `Commitment warning planning failed for ${failures.length} commitment(s)`,
            );
        }
        return { commitments: uuids.length, queued };
    }

    private reconcile(ctx: RequestContext, uuid: string, today: string): Promise<boolean> {
        return withAggregateLock(
            this.connection,
            ctx,
            commitmentWarningLockKey(uuid),
            async txCtx => {
                const facts = await this.facts.load(txCtx, uuid);
                if (facts?.live && (facts.state === 'UNAVAILABLE' || facts.state === 'STALE')) {
                    return false;
                }
                const [row] = await ctxQuery<TaskRow[]>(this.connection, txCtx, LATEST_SQL, [uuid]);
                const moved = !!row && !!facts && row.periodEnd !== facts.periodEnd;
                const latest = row && !(moved && row.status === 'closed') ? row : null;
                const warn = !!facts && !moved && forecastCondition({ ...facts, today });
                const decision = planWarning(latest ? this.stateOf(latest) : null, {
                    warn,
                    percent: facts ? shortfallPercent(facts.forecastRatio) : null,
                    filed: !!facts?.filed,
                });
                switch (decision) {
                    case 'skip':
                        return false;
                    case 'requeue':
                        await this.touch(
                            txCtx,
                            latest!.id,
                            `${QUEUE_NEXT}, "plannerRequeues" = "plannerRequeues" + 1`,
                        );
                        return true;
                    case 'close-local':
                        await this.closeLocal(txCtx, latest!.id);
                        return false;
                    case 'close':
                        return this.close(txCtx, latest!);
                    case 'update':
                        return this.update(txCtx, latest!, facts!);
                    case 'open':
                        return this.open(txCtx, uuid, facts!);
                }
            },
        );
    }

    private stateOf(row: TaskRow): WarningTaskState {
        return {
            status: row.status,
            sendStatus: row.sendStatus,
            sentPercent: Number(row.sentPercent),
            rejected: isRejectedBodyStatus(row.httpStatus),
            untried: row.lastSentAt === null && row.retryCount === 0 && row.plannerRequeues === 0,
            plannerRequeues: row.plannerRequeues,
            failedForMs: Number(row.failedForMs),
        };
    }

    private async touch(ctx: RequestContext, id: number, set: string): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_commitment_warning_task SET ${set}, "updatedAt" = now() WHERE id = $1`,
            [id],
        );
    }

    private async closeLocal(ctx: RequestContext, id: number): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_commitment_warning_task SET status = 'closed', "closedOutcome" = 'auto-closed',
                "sendStatus" = 'idle', "pendingBody" = NULL, "pendingCloses" = false, "nextRetryAt" = NULL,
                "updatedAt" = now() WHERE id = $1 AND "sendStatus" <> 'sent'`,
            [id],
        );
    }

    private async queueRevision(
        ctx: RequestContext,
        row: TaskRow,
        body: CommitmentWarningBody,
        closes: boolean,
        percent: string,
    ): Promise<boolean> {
        const revision = row.revision + 1;
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_commitment_warning_task SET revision = $2, "pendingBody" = $3, "pendingCloses" = $4,
                "idempotencyKey" = $5, "sentPercent" = $6, ${QUEUE_NEXT}, "updatedAt" = now() WHERE id = $1`,
            [
                row.id,
                revision,
                { ...body, revision },
                closes,
                warningIdempotencyKey(row.businessKey, revision),
                percent,
            ],
        );
        return true;
    }

    private close(ctx: RequestContext, row: TaskRow): Promise<boolean> {
        const body = buildCommitmentWarningCloseBody({
            sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
            businessKey: row.businessKey,
            revision: row.revision + 1,
            ownerErpId: row.ownerErpId,
            documentUrl: row.documentUrl,
        });
        return this.queueRevision(ctx, row, body, true, row.sentPercent);
    }

    private update(
        ctx: RequestContext,
        row: TaskRow,
        facts: WarningCommitmentFacts,
    ): Promise<boolean> {
        const body = buildCommitmentWarningBody({
            sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
            managerPublicUrl: this.options.managerPublicUrl,
            revision: row.revision + 1,
            facts: { ...facts, ownerErpId: row.ownerErpId },
        });
        if (!body) return Promise.resolve(false);
        return this.queueRevision(
            ctx,
            row,
            body,
            false,
            String(body.commitmentWarning?.projectedShortfallPercent),
        );
    }

    private async open(
        ctx: RequestContext,
        uuid: string,
        facts: WarningCommitmentFacts,
    ): Promise<boolean> {
        const body = buildCommitmentWarningBody({
            sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
            managerPublicUrl: this.options.managerPublicUrl,
            revision: 1,
            facts,
        });
        if (!body) {
            if (!this.warned.has(uuid)) {
                this.warned.add(uuid);
                Logger.warn(
                    `Commitment ${uuid}: no manager, partner or public URL for a warning task`,
                    loggerCtx,
                );
            }
            return false;
        }
        const businessKey = commitmentWarningKey(uuid, facts.periodEnd);
        const inserted = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `INSERT INTO external_commitment_warning_task
                (uuid, "commitmentUuid", "periodEnd", "documentUrl", "sentPercent", "ownerErpId", "businessKey", status,
                 revision, "pendingBody", "pendingCloses", "idempotencyKey", "sendStatus", "nextRetryAt")
             VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, 'open', 1, $7, false, $8, 'queued', now())
             ON CONFLICT ("businessKey") DO NOTHING RETURNING id`,
            [
                uuid,
                facts.periodEnd,
                body.documentUrl,
                String(body.commitmentWarning?.projectedShortfallPercent),
                facts.ownerErpId,
                businessKey,
                body,
                warningIdempotencyKey(businessKey, 1),
            ],
        );
        return inserted.length > 0;
    }
}
