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
    buildPartnerFollowupBody,
    buildPartnerFollowupCloseBody,
    partnerFollowupLockKey,
    followupIdempotencyKey,
} from './partner-followup-body';
import {
    PartnerFollowupFactsService,
    type LiveFollowupFacts,
} from './partner-followup-facts.service';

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
    FROM external_partner_followup_task WHERE "recordUuid" = $1 ORDER BY id DESC LIMIT 1`;

// Decides under the record lock and only queues the request; the sender calls Work with no lock held.
@Injectable()
export class PartnerFollowupPlannerService {
    private readonly warned = new Set<string>();

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: PartnerFollowupFactsService,
        private readonly requestContextService: RequestContextService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async planAll(): Promise<{ records: number; queued: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const uuids = (await this.facts.candidateUuids(ctx)).map(row => row.uuid);
        let queued = 0;
        const failures: string[] = [];
        for (const uuid of uuids) {
            try {
                if (await this.reconcile(ctx, uuid)) queued += 1;
            } catch (error) {
                const text = error instanceof Error ? error.message : String(error);
                Logger.error(`Partner follow-up planning failed for ${uuid}: ${text}`, loggerCtx);
                failures.push(uuid);
            }
        }
        if (failures.length > 0) {
            throw new Error(`Partner follow-up planning failed for ${failures.length} record(s)`);
        }
        return { records: uuids.length, queued };
    }

    private reconcile(ctx: RequestContext, uuid: string): Promise<boolean> {
        return withAggregateLock(
            this.connection,
            ctx,
            partnerFollowupLockKey(uuid),
            async txCtx => {
                const facts = await this.facts.load(txCtx, uuid);
                const [latest] = await ctxQuery<TaskRow[]>(this.connection, txCtx, LATEST_SQL, [
                    uuid,
                ]);
                const pending = !!facts?.live;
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
                if (decision.kind === 'close') return this.close(txCtx, latest);
                return this.open(txCtx, uuid, facts);
            },
        );
    }

    private async touch(ctx: RequestContext, id: number, set: string): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_partner_followup_task SET ${set}, "updatedAt" = now() WHERE id = $1`,
            [id],
        );
    }

    // A task Work never received is closed here; one it knows gets a closing revision.
    private async close(
        ctx: RequestContext,
        latest: TaskRow & { ownerErpId: string },
    ): Promise<boolean> {
        if (latest.lastSentAt === null) {
            await ctxQuery(
                this.connection,
                ctx,
                `UPDATE external_partner_followup_task SET status = 'closed', "closedOutcome" = 'auto-closed',
                    "sendStatus" = 'idle', "pendingBody" = NULL, "pendingCloses" = false, "nextRetryAt" = NULL,
                    "updatedAt" = now() WHERE id = $1 AND "sendStatus" <> 'sent'`,
                [latest.id],
            );
            return false;
        }
        const revision = latest.revision + 1;
        const body = buildPartnerFollowupCloseBody({
            sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
            businessKey: latest.businessKey,
            revision,
            ownerErpId: latest.ownerErpId,
        });
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_partner_followup_task SET revision = $2, "pendingBody" = $3, "pendingCloses" = true,
                "idempotencyKey" = $4, "sendStatus" = 'queued', "nextRetryAt" = now(), "retryCount" = 0,
                "firstFailedAt" = NULL, "lastError" = NULL, "httpStatus" = NULL, "updatedAt" = now() WHERE id = $1`,
            [latest.id, revision, body, followupIdempotencyKey(latest.businessKey, revision)],
        );
        return true;
    }

    private async open(
        ctx: RequestContext,
        uuid: string,
        facts: LiveFollowupFacts | null,
    ): Promise<boolean> {
        const [{ n }] = await ctxQuery<Array<{ n: number }>>(
            this.connection,
            ctx,
            `SELECT count(*)::int AS n FROM external_partner_followup_task WHERE "recordUuid" = $1`,
            [uuid],
        );
        const businessKey = planReviewKey(uuid, n);
        const body = facts
            ? buildPartnerFollowupBody({
                  sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                  businessKey,
                  revision: 1,
                  managerPublicUrl: this.options.managerPublicUrl,
                  facts,
              })
            : null;
        if (!facts || !body) {
            if (!this.warned.has(uuid)) {
                this.warned.add(uuid);
                Logger.warn(`Follow-up record ${uuid}: no assignee for a task`, loggerCtx);
            }
            return false;
        }
        await ctxQuery(
            this.connection,
            ctx,
            `INSERT INTO external_partner_followup_task
                (uuid, "recordUuid", "ownerErpId", "businessKey", status, revision, "pendingBody",
                 "pendingCloses", "idempotencyKey", "sendStatus", "nextRetryAt")
             VALUES (gen_random_uuid(), $1, $2, $3, 'open', 1, $4, false, $5, 'queued', now())`,
            [uuid, facts.ownerErpId, businessKey, body, followupIdempotencyKey(businessKey, 1)],
        );
        return true;
    }
}
