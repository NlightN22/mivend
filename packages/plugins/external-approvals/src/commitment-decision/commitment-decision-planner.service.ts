import { Inject, Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { planReviewKey } from '../plan-review/plan-review-body';
import { planReview, type ReviewTaskState } from '../plan-review/plan-review-plan';
import { isRejectedBodyStatus } from '../response-mapping';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import {
    buildCommitmentDecisionBody,
    buildCommitmentDecisionCloseBody,
    commitmentDecisionLockKey,
    decisionIdempotencyKey,
} from './commitment-decision-body';
import {
    CommitmentDecisionFactsService,
    type LiveCommitmentFacts,
} from './commitment-decision-facts.service';

interface TaskRow extends Omit<ReviewTaskState, 'rejected'> {
    httpStatus: number | null;
    retryCount: number;
    id: number;
    businessKey: string;
    revision: number;
    lastSentAt: Date | null;
}

const LATEST_SQL = `SELECT id, "businessKey", status, "ownerErpId", "sendStatus", "pendingCloses", revision, "lastSentAt",
    "httpStatus", "plannerRequeues", "retryCount", (extract(epoch FROM now() - "updatedAt") * 1000)::bigint AS "failedForMs"
    FROM external_commitment_decision_task WHERE "commitmentUuid" = $1 ORDER BY id DESC LIMIT 1`;

// Decides under the commitment lock and only queues the request; the sender calls Work with no lock held.
@Injectable()
export class CommitmentDecisionPlannerService {
    private readonly warned = new Set<string>();

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: CommitmentDecisionFactsService,
        private readonly requestContextService: RequestContextService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async planAll(): Promise<{ commitments: number; queued: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const uuids = (await this.facts.candidateUuids(ctx)).map(row => row.uuid);
        let queued = 0;
        const failures: string[] = [];
        for (const uuid of uuids) {
            try {
                if (await this.reconcile(ctx, uuid)) queued += 1;
            } catch (error) {
                const text = error instanceof Error ? error.message : String(error);
                Logger.error(`Commitment decision planning failed for ${uuid}: ${text}`, loggerCtx);
                failures.push(uuid);
            }
        }
        if (failures.length > 0) {
            throw new Error(
                `Commitment decision planning failed for ${failures.length} commitment(s)`,
            );
        }
        return { commitments: uuids.length, queued };
    }

    private reconcile(ctx: RequestContext, uuid: string): Promise<boolean> {
        return withAggregateLock(
            this.connection,
            ctx,
            commitmentDecisionLockKey(uuid),
            async txCtx => {
                const facts = await this.facts.load(txCtx, uuid);
                const [latest] = await ctxQuery<TaskRow[]>(this.connection, txCtx, LATEST_SQL, [
                    uuid,
                ]);
                const pending = !!facts?.live && facts.unreachable && !facts.decisionResolution;
                const decision = planReview(
                    latest
                        ? {
                              ...latest,
                              rejected: isRejectedBodyStatus(latest.httpStatus),
                              untried:
                                  latest.sendStatus === 'queued' &&
                                  latest.lastSentAt === null &&
                                  latest.retryCount === 0 &&
                                  latest.plannerRequeues === 0,
                              failedForMs: Number(latest.failedForMs),
                          }
                        : null,
                    pending,
                    facts?.ownerErpId ?? null,
                );
                if (decision.kind === 'skip') return false;
                if (decision.kind === 'requeue') {
                    await this.touch(
                        txCtx,
                        latest.id,
                        `"sendStatus" = 'queued', "nextRetryAt" = now(), "retryCount" = 0, "firstFailedAt" = NULL, "plannerRequeues" = "plannerRequeues" + 1`,
                    );
                    return true;
                }
                if (decision.kind === 'close') return this.close(txCtx, latest, facts);
                return this.open(txCtx, uuid, facts);
            },
        );
    }

    private async touch(ctx: RequestContext, id: number, set: string): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_commitment_decision_task SET ${set}, "updatedAt" = now() WHERE id = $1`,
            [id],
        );
    }

    // A task Work never received is closed here; one it knows gets a closing revision carrying the recorded decision.
    private async close(
        ctx: RequestContext,
        latest: TaskRow & { ownerErpId: string },
        facts: LiveCommitmentFacts | null,
    ): Promise<boolean> {
        if (latest.lastSentAt === null) {
            await ctxQuery(
                this.connection,
                ctx,
                `UPDATE external_commitment_decision_task SET status = 'closed', "closedOutcome" = 'auto-closed',
                    "sendStatus" = 'idle', "pendingBody" = NULL, "pendingCloses" = false, "nextRetryAt" = NULL,
                    "updatedAt" = now() WHERE id = $1 AND "sendStatus" <> 'sent'`,
                [latest.id],
            );
            return false;
        }
        const revision = latest.revision + 1;
        const body = buildCommitmentDecisionCloseBody({
            sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
            businessKey: latest.businessKey,
            revision,
            ownerErpId: latest.ownerErpId,
            resolution: facts?.decisionResolution
                ? { resolution: facts.decisionResolution, reason: facts.decisionReason }
                : null,
        });
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_commitment_decision_task SET revision = $2, "pendingBody" = $3, "pendingCloses" = true,
                "idempotencyKey" = $4, "sendStatus" = 'queued', "nextRetryAt" = now(), "retryCount" = 0,
                "firstFailedAt" = NULL, "lastError" = NULL, "httpStatus" = NULL, "updatedAt" = now() WHERE id = $1`,
            [latest.id, revision, body, decisionIdempotencyKey(latest.businessKey, revision)],
        );
        return true;
    }

    private async open(
        ctx: RequestContext,
        uuid: string,
        facts: LiveCommitmentFacts | null,
    ): Promise<boolean> {
        const [{ n }] = await ctxQuery<Array<{ n: number }>>(
            this.connection,
            ctx,
            `SELECT count(*)::int AS n FROM external_commitment_decision_task WHERE "commitmentUuid" = $1`,
            [uuid],
        );
        const businessKey = planReviewKey(uuid, n);
        const body = facts
            ? buildCommitmentDecisionBody({
                  sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                  managerPublicUrl: this.options.managerPublicUrl,
                  businessKey,
                  revision: 1,
                  facts,
              })
            : null;
        if (!facts || !body) {
            if (!this.warned.has(uuid)) {
                this.warned.add(uuid);
                Logger.warn(
                    `Commitment ${uuid}: no manager, partner, ratio or public URL for a decision task`,
                    loggerCtx,
                );
            }
            return false;
        }
        await ctxQuery(
            this.connection,
            ctx,
            `INSERT INTO external_commitment_decision_task
                (uuid, "commitmentUuid", "commitmentId", "ownerErpId", "businessKey", status, revision, "pendingBody",
                 "pendingCloses", "idempotencyKey", "sendStatus", "nextRetryAt")
             VALUES (gen_random_uuid(), $1, $2, $3, $4, 'open', 1, $5, false, $6, 'queued', now())`,
            [
                uuid,
                facts.commitmentId,
                facts.ownerErpId,
                businessKey,
                body,
                decisionIdempotencyKey(businessKey, 1),
            ],
        );
        return true;
    }
}
