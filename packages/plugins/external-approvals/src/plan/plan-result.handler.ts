import { Injectable, Logger } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { SalesPlanLifecycleService, planLockKey } from '@mivend/plugin-sales-planning';
import { randomUUID } from 'crypto';
import { ctxQuery, withAggregateLock } from 'shared';

import { parseApprovalMessage } from '../approval-event';
import type { ApprovalEvent } from '../approval-event';
import { ExternalApprovalResult } from '../entities/external-approval-result.entity';
import type { NewResultRow } from '../result-store';
import { lastDecisionComment } from '../result-decision';
import { loggerCtx } from '../types';

interface PlanRequestRow {
    id: number;
    uuid: string;
    versionId: number;
    versionUuid: string;
    versionNumber: number;
    status: string;
}

const FIND = `SELECT r.id, r.uuid, r."versionId", r."versionUuid", r."versionNumber", r.status,
        v."planId" AS "planId"
    FROM external_plan_approval_request r JOIN sales_plan_version v ON v.id = r."versionId"
    WHERE r."approvalId" = $1 OR ($2::text IS NOT NULL AND r."idempotencyKey"::text = $2)
    ORDER BY COALESCE(r."approvalId" = $1, false) DESC LIMIT 1`;

export type PlanResultOutcome = 'applied' | 'stale' | 'rejected' | 'duplicate';

// The result of a sales plan approval; null when the approval is not a plan one, so the order path takes it.
@Injectable()
export class PlanResultHandler {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly lifecycle: SalesPlanLifecycleService,
    ) {}

    async tryHandle(ctx: RequestContext, value: string | null): Promise<PlanResultOutcome | null> {
        const parsed = parseApprovalMessage(value);
        if (!parsed.ok) return null;
        const { event } = parsed;
        const found = await this.find(ctx, event);
        if (!found) return null;
        return withAggregateLock(this.connection, ctx, planLockKey(found.planId), async txCtx => {
            const [request] = await ctxQuery<PlanRequestRow[]>(
                this.connection,
                txCtx,
                `SELECT id, uuid, "versionId", "versionUuid", "versionNumber", status
                   FROM external_plan_approval_request WHERE id = $1`,
                [found.id],
            );
            const problem = this.problemOf(event, request);
            if (problem) {
                if (problem.status === 'stale') Logger.warn(problem.reason, loggerCtx);
                return (await this.insert(txCtx, event, request, problem.status, problem.reason))
                    ? problem.status
                    : 'duplicate';
            }
            const comment = lastDecisionComment(event.payload.decisions);
            const decision = await this.lifecycle.applyDecision(txCtx, {
                versionId: request.versionId,
                entityVersion: request.versionNumber,
                outcome: event.payload.outcome,
                decidedBy: comment
                    ? `external approvals: ${comment}`.slice(0, 250)
                    : 'external approvals',
            });
            if (!decision.applied) {
                const reason = `Decision ignored: ${decision.reason}`;
                await ctxQuery(
                    this.connection,
                    txCtx,
                    `UPDATE external_plan_approval_request
                        SET "approvalId" = $2, "lastError" = $3, "updatedAt" = now() WHERE id = $1`,
                    [request.id, event.payload.approvalId, reason],
                );
                return (await this.insert(txCtx, event, request, 'stale', reason))
                    ? 'stale'
                    : 'duplicate';
            }
            if (!(await this.insert(txCtx, event, request, 'applied', null))) return 'duplicate';
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE external_plan_approval_request
                    SET status = 'completed', "approvalId" = $2, outcome = $3, "completedAt" = now(), "updatedAt" = now()
                  WHERE id = $1`,
                [request.id, event.payload.approvalId, event.payload.outcome],
            );
            return 'applied';
        });
    }

    private problemOf(
        event: ApprovalEvent,
        request: PlanRequestRow,
    ): { status: 'stale' | 'rejected'; reason: string } | null {
        if (
            event.entityId !== request.versionUuid ||
            event.entityVersion !== request.versionNumber
        ) {
            return {
                status: 'stale',
                reason: `Result for another version of plan version ${request.versionId}`,
            };
        }
        if (request.status === 'completed') {
            return { status: 'rejected', reason: 'The plan request is already completed' };
        }
        return null;
    }

    private async find(
        ctx: RequestContext,
        event: ApprovalEvent,
    ): Promise<(PlanRequestRow & { planId: number }) | null> {
        const [row] = await ctxQuery<Array<PlanRequestRow & { planId: number }>>(
            this.connection,
            ctx,
            FIND,
            [event.payload.approvalId, event.causationId ?? null],
        );
        return row ?? null;
    }

    private async insert(
        ctx: RequestContext,
        event: ApprovalEvent,
        request: PlanRequestRow,
        status: NewResultRow['status'],
        reason: string | null,
    ): Promise<boolean> {
        const result = await this.connection
            .getRepository(ctx, ExternalApprovalResult)
            .createQueryBuilder()
            .insert()
            .values({
                eventId: event.eventId,
                approvalId: event.payload.approvalId,
                requestUuid: request.uuid,
                eventType: event.eventType,
                outcome: event.payload.outcome,
                entityVersion: event.entityVersion,
                status,
                reason,
                uuid: randomUUID(),
                receivedAt: new Date(),
            })
            .orIgnore()
            .execute();
        return Array.isArray(result.raw) && result.raw.length > 0;
    }
}
