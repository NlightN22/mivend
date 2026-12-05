import { Inject, Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { NotificationTypeSettingService } from '@mivend/plugin-notification';
import { SalesPlan, SalesPlanRangeAckService } from '@mivend/plugin-sales-planning';
import { TooManyRangeChangesError } from '@mivend/plugin-territories';
import { ctxQuery, ctxQueryBounded, withAggregateLock } from 'shared';

import { isRejectedBodyStatus } from '../response-mapping';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import {
    buildPlanReviewBody,
    buildPlanReviewCloseBody,
    PLAN_REVIEW_KIND,
    planReviewKey,
    reviewIdempotencyKey,
} from './plan-review-body';
import { PlanReviewFactsService, type PlanReviewPlanFacts } from './plan-review-facts.service';
import { PlanReviewTransfersService, type ReviewChange } from './plan-review-transfers.service';
import { planReview, type ReviewTaskState } from './plan-review-plan';
import { PlanReviewResolutionService } from './plan-review-resolution.service';

export const planReviewLockKey = (changeUuid: string): string => `plan-review:${changeUuid}`;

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
    FROM external_plan_review_task WHERE "changeUuid" = $1 AND "planId" = $2 ORDER BY id DESC LIMIT 1`;

// Decides under the change lock and only queues the request; the sender calls Work with no lock held.
@Injectable()
export class PlanReviewPlannerService {
    private readonly warned = new Set<string>();

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: PlanReviewFactsService,
        private readonly acks: SalesPlanRangeAckService,
        private readonly transfers: PlanReviewTransfersService,
        private readonly resolutions: PlanReviewResolutionService,
        private readonly settings: NotificationTypeSettingService,
        private readonly requestContextService: RequestContextService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async planAll(): Promise<{ plans: number; queued: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const ids = [
            ...(await this.facts.candidatePlanIds(ctx)),
            ...(await this.transfers.candidatePlanIds(ctx)),
        ].map(row => Number(row.id));
        const plans = [...new Set(ids)];
        let queued = 0;
        const failures: number[] = [];
        for (const id of plans) {
            try {
                queued += await this.planPlan(ctx, id);
            } catch (error) {
                const text = error instanceof Error ? error.message : String(error);
                Logger.error(`Plan review planning failed for plan ${id}: ${text}`, loggerCtx);
                failures.push(id);
            }
        }
        if (failures.length > 0) {
            throw new Error(`Plan review planning failed for ${failures.length} plan(s)`);
        }
        return { plans: plans.length, queued };
    }

    private async planPlan(ctx: RequestContext, planId: number): Promise<number> {
        const plan = await this.connection.getRepository(ctx, SalesPlan).findOneBy({ id: planId });
        if (!plan) return 0;
        let pending: ReviewChange[];
        try {
            // A plan without an effective version (cancelled) has nothing to review: open tasks close.
            pending =
                plan.effectiveVersionId === null
                    ? []
                    : [
                          ...(await this.acks.pending(ctx, plan)),
                          ...(await this.transfers.pending(ctx, planId)),
                      ];
        } catch (error) {
            if (error instanceof TooManyRangeChangesError) {
                Logger.warn(`Plan ${planId}: too many range changes for review tasks`, loggerCtx);
                return 0;
            }
            throw error;
        }
        const open = await ctxQueryBounded<{ changeUuid: string }>(
            this.connection,
            ctx,
            `SELECT DISTINCT "changeUuid" FROM external_plan_review_task WHERE "planId" = $1 AND status = 'open'`,
            [planId],
            50_000,
        );
        const enabled = await this.settings.isEnabled(ctx, PLAN_REVIEW_KIND);
        const facts = plan.effectiveVersionId === null ? null : await this.facts.load(ctx, planId);
        const byUuid = new Map(pending.map(change => [change.uuid, change]));
        let queued = 0;
        for (const uuid of new Set([...byUuid.keys(), ...open.map(row => row.changeUuid)])) {
            const change = byUuid.get(uuid) ?? null;
            if (change && !enabled) continue;
            if (await this.reconcile(ctx, planId, uuid, change, facts)) queued += 1;
        }
        return queued;
    }

    private reconcile(
        ctx: RequestContext,
        planId: number,
        changeUuid: string,
        change: ReviewChange | null,
        facts: PlanReviewPlanFacts | null,
    ): Promise<boolean> {
        return withAggregateLock(
            this.connection,
            ctx,
            planReviewLockKey(changeUuid),
            async txCtx => {
                const [latest] = await ctxQuery<TaskRow[]>(this.connection, txCtx, LATEST_SQL, [
                    changeUuid,
                    planId,
                ]);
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
                    change !== null,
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
                if (decision.kind === 'close') {
                    const reassigned =
                        change !== null &&
                        !!facts?.ownerErpId &&
                        facts.ownerErpId !== latest.ownerErpId;
                    return this.close(txCtx, planId, changeUuid, latest, reassigned);
                }
                return this.open(txCtx, planId, changeUuid, change, facts);
            },
        );
    }

    private async touch(ctx: RequestContext, id: number, set: string): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_plan_review_task SET ${set}, "updatedAt" = now() WHERE id = $1`,
            [id],
        );
    }

    // A task Work never received is closed here; one it knows gets a closing revision.
    private async close(
        ctx: RequestContext,
        planId: number,
        changeUuid: string,
        latest: TaskRow,
        reassigned: boolean,
    ): Promise<boolean> {
        if (latest.lastSentAt === null) {
            // The sender claims without this lock: a row it took meanwhile is left to the next pass.
            await ctxQuery(
                this.connection,
                ctx,
                `UPDATE external_plan_review_task SET status = 'closed', "closedOutcome" = 'auto-closed',
                    "sendStatus" = 'idle', "pendingBody" = NULL, "pendingCloses" = false, "nextRetryAt" = NULL,
                    "updatedAt" = now() WHERE id = $1 AND "sendStatus" <> 'sent'`,
                [latest.id],
            );
            return false;
        }
        const revision = latest.revision + 1;
        const body = buildPlanReviewCloseBody({
            sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
            businessKey: latest.businessKey,
            revision,
            ownerErpId: latest.ownerErpId,
            resolution: await this.resolutions.of(ctx, planId, changeUuid, reassigned),
        });
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_plan_review_task SET revision = $2, "pendingBody" = $3, "pendingCloses" = true,
                "idempotencyKey" = $4, "sendStatus" = 'queued', "nextRetryAt" = now(), "retryCount" = 0,
                "firstFailedAt" = NULL, "lastError" = NULL, "httpStatus" = NULL, "updatedAt" = now() WHERE id = $1`,
            [latest.id, revision, body, reviewIdempotencyKey(latest.businessKey, revision)],
        );
        return true;
    }

    private async open(
        ctx: RequestContext,
        planId: number,
        changeUuid: string,
        change: ReviewChange | null,
        facts: PlanReviewPlanFacts | null,
    ): Promise<boolean> {
        if (!change || !facts?.ownerErpId || facts.planAmountMinor === null || !facts.currency) {
            const key = `${planId}:${changeUuid}`;
            if (!this.warned.has(key)) {
                this.warned.add(key);
                Logger.warn(
                    `Plan ${planId}: no owner, amount or currency for a review task`,
                    loggerCtx,
                );
            }
            return false;
        }
        const [{ n }] = await ctxQuery<Array<{ n: number }>>(
            this.connection,
            ctx,
            `SELECT count(*)::int AS n FROM external_plan_review_task WHERE "changeUuid" = $1`,
            [changeUuid],
        );
        const businessKey = planReviewKey(changeUuid, n);
        const body = buildPlanReviewBody({
            sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
            managerPublicUrl: this.options.managerPublicUrl,
            businessKey,
            revision: 1,
            facts: {
                changeUuid,
                planId,
                planNumber: facts.planNumber,
                ownerErpId: facts.ownerErpId,
                departmentErpId: facts.departmentErpId,
                departmentName: facts.departmentName,
                territoryName: facts.territoryName,
                productTerritoryName: change.productTerritoryName,
                transfer: change.transfer,
                effectiveFrom: change.effectiveFrom,
                products: change.products,
                customers: change.customers,
                planAmountMinor: facts.planAmountMinor,
                currency: facts.currency,
            },
        });
        await ctxQuery(
            this.connection,
            ctx,
            `INSERT INTO external_plan_review_task
                (uuid, "changeUuid", "planId", "ownerErpId", "businessKey", status, revision, "pendingBody",
                 "pendingCloses", "idempotencyKey", "sendStatus", "nextRetryAt")
             VALUES (gen_random_uuid(), $1, $2, $3, $4, 'open', 1, $5, false, $6, 'queued', now())`,
            [
                changeUuid,
                planId,
                facts.ownerErpId,
                businessKey,
                body,
                reviewIdempotencyKey(businessKey, 1),
            ],
        );
        return true;
    }
}
