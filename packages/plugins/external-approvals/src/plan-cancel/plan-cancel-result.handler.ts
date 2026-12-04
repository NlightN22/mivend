import { Injectable, Logger } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { SalesPlanCancellationDecisionService, planLockKey } from '@mivend/plugin-sales-planning';
import { randomUUID } from 'crypto';
import { ctxQuery, withAggregateLock } from 'shared';

import { parseApprovalMessage } from '../approval-event';
import type { ApprovalEvent } from '../approval-event';
import { ExternalApprovalResult } from '../entities/external-approval-result.entity';
import type { NewResultRow } from '../result-store';
import { lastDecisionComment } from '../result-decision';
import { loggerCtx } from '../types';

interface CancelRequestRow {
    id: number;
    uuid: string;
    cancellationId: number;
    documentUuid: string;
    documentVersion: number;
    status: string;
}

const COLUMNS = `r.id, r.uuid, r."cancellationId", r."documentUuid", r."documentVersion", r.status`;
const FIND = `SELECT ${COLUMNS}, c."planId"
    FROM external_plan_cancel_request r JOIN sales_plan_cancellation c ON c.id = r."cancellationId"
    WHERE r."approvalId" = $1 OR ($2::text IS NOT NULL AND r."idempotencyKey"::text = $2)
    ORDER BY COALESCE(r."approvalId" = $1, false) DESC, r."documentVersion" DESC LIMIT 1`;

export type PlanCancelOutcome = 'applied' | 'stale' | 'rejected' | 'duplicate';

// The result of a plan cancellation approval; null when the approval is not one, so the next handler takes it.
@Injectable()
export class PlanCancelResultHandler {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly cancellations: SalesPlanCancellationDecisionService,
    ) {}

    async tryHandle(ctx: RequestContext, value: string | null): Promise<PlanCancelOutcome | null> {
        const parsed = parseApprovalMessage(value);
        if (!parsed.ok) return null;
        const { event } = parsed;
        const [found] = await ctxQuery<Array<CancelRequestRow & { planId: number }>>(
            this.connection,
            ctx,
            FIND,
            [event.payload.approvalId, event.causationId ?? null],
        );
        if (!found) return null;
        return withAggregateLock(this.connection, ctx, planLockKey(found.planId), async txCtx => {
            const [request] = await ctxQuery<CancelRequestRow[]>(
                this.connection,
                txCtx,
                `SELECT ${COLUMNS} FROM external_plan_cancel_request r WHERE r.id = $1`,
                [found.id],
            );
            const problem = this.problemOf(event, request);
            if (problem) {
                if (problem.status === 'stale') Logger.warn(problem.reason, loggerCtx);
                return this.stored(txCtx, event, request, problem.status, problem.reason);
            }
            if (!(await this.insert(txCtx, event, request, 'applied', null))) return 'duplicate';
            const comment = lastDecisionComment(event.payload.decisions) ?? null;
            const decision = await this.cancellations.applyDecision(txCtx, {
                cancellationId: request.cancellationId,
                revision: request.documentVersion,
                outcome: event.payload.outcome,
                comment,
                decidedBy: 'external approvals',
                auto: event.payload.auto === true,
            });
            const reason = decision.applied ? null : `Decision ignored: ${decision.reason}`;
            if (reason) {
                Logger.warn(reason, loggerCtx);
                await ctxQuery(
                    this.connection,
                    txCtx,
                    `UPDATE external_approval_result SET status = 'stale', reason = $2 WHERE "eventId" = $1`,
                    [event.eventId, reason],
                );
            }
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE external_plan_cancel_request
                    SET status = 'completed', "approvalId" = $2, outcome = $3,
                        "lastError" = COALESCE($4, "lastError"), "completedAt" = now(), "updatedAt" = now()
                  WHERE id = $1`,
                [request.id, event.payload.approvalId, event.payload.outcome, reason],
            );
            return decision.applied ? 'applied' : 'stale';
        });
    }

    private async stored(
        ctx: RequestContext,
        event: ApprovalEvent,
        request: CancelRequestRow,
        status: 'stale' | 'rejected',
        reason: string,
    ): Promise<PlanCancelOutcome> {
        return (await this.insert(ctx, event, request, status, reason)) ? status : 'duplicate';
    }

    private problemOf(
        event: ApprovalEvent,
        request: CancelRequestRow,
    ): { status: 'stale' | 'rejected'; reason: string } | null {
        if (
            event.entityId !== request.documentUuid ||
            event.entityVersion !== request.documentVersion
        ) {
            return {
                status: 'stale',
                reason: `Result for another revision of plan cancellation ${request.cancellationId}`,
            };
        }
        if (request.status === 'completed') {
            return {
                status: 'rejected',
                reason: 'The plan cancellation request is already completed',
            };
        }
        return null;
    }

    private async find(
        ctx: RequestContext,
        event: ApprovalEvent,
    ): Promise<(CancelRequestRow & { planId: number }) | null> {
        const [row] = await ctxQuery<Array<CancelRequestRow & { planId: number }>>(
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
        request: CancelRequestRow,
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
