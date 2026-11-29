import { Injectable, Logger } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { SalesPlanPartDecisionService, planLockKey } from '@mivend/plugin-sales-planning';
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
    partId: number;
    documentUuid: string;
    documentVersion: number;
    status: string;
}

const FIND = `SELECT r.id, r.uuid, r."partId", r."documentUuid", r."documentVersion", r.status,
        pt."planId" AS "planId"
    FROM external_plan_approval_request r JOIN sales_plan_part pt ON pt.id = r."partId"
    WHERE r."partId" IS NOT NULL
      AND (r."approvalId" = $1 OR ($2::text IS NOT NULL AND r."idempotencyKey"::text = $2))
    ORDER BY COALESCE(r."approvalId" = $1, false) DESC, r."partRevision" DESC LIMIT 1`;

export type PlanResultOutcome = 'applied' | 'stale' | 'rejected' | 'duplicate';

// The result of a sales plan part approval; null when the approval is not a plan one, so the order path takes it.
@Injectable()
export class PlanResultHandler {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly parts: SalesPlanPartDecisionService,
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
                `SELECT id, uuid, "partId", "documentUuid", "documentVersion", status
                   FROM external_plan_approval_request WHERE id = $1`,
                [found.id],
            );
            const problem = this.problemOf(event, request);
            if (problem) {
                if (problem.status === 'stale') Logger.warn(problem.reason, loggerCtx);
                return this.stored(txCtx, event, request, problem.status, problem.reason);
            }
            const comment = lastDecisionComment(event.payload.decisions) ?? null;
            const decision = await this.parts.applyDecision(txCtx, {
                partId: request.partId,
                revision: request.documentVersion,
                outcome: event.payload.outcome,
                comment,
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
                return this.stored(txCtx, event, request, 'stale', reason);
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

    private async stored(
        ctx: RequestContext,
        event: ApprovalEvent,
        request: PlanRequestRow,
        status: 'stale' | 'rejected',
        reason: string,
    ): Promise<PlanResultOutcome> {
        return (await this.insert(ctx, event, request, status, reason)) ? status : 'duplicate';
    }

    private problemOf(
        event: ApprovalEvent,
        request: PlanRequestRow,
    ): { status: 'stale' | 'rejected'; reason: string } | null {
        if (
            event.entityId !== request.documentUuid ||
            event.entityVersion !== request.documentVersion
        ) {
            return {
                status: 'stale',
                reason: `Result for another revision of plan part ${request.partId}`,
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
