import { Injectable, Logger } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { SliceSetApprovalDecisionService, setLockKey } from '@mivend/plugin-sales-planning';
import { randomUUID } from 'crypto';
import { ctxQuery, withAggregateLock } from 'shared';

import { parseApprovalMessage } from '../approval-event';
import type { ApprovalEvent } from '../approval-event';
import { ExternalApprovalResult } from '../entities/external-approval-result.entity';
import type { NewResultRow } from '../result-store';
import { lastDecisionComment } from '../result-decision';
import { loggerCtx } from '../types';

interface SliceSetRequestRow {
    id: number;
    uuid: string;
    approvalRequestId: number;
    documentUuid: string;
    documentVersion: number;
    status: string;
}

const COLUMNS = `r.id, r.uuid, r."approvalRequestId", r."documentUuid", r."documentVersion", r.status`;
const FIND = `SELECT ${COLUMNS}, c."setId"
    FROM external_slice_set_request r JOIN sales_slice_set_approval c ON c.id = r."approvalRequestId"
    WHERE r."approvalId" = $1 OR ($2::text IS NOT NULL AND r."idempotencyKey"::text = $2)
    ORDER BY COALESCE(r."approvalId" = $1, false) DESC, r."documentVersion" DESC LIMIT 1`;

export type SliceSetOutcome = 'applied' | 'stale' | 'rejected' | 'duplicate';

// The result of a slice set approval; null when the approval is not one, so the next handler takes it.
@Injectable()
export class SliceSetResultHandler {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly decisions: SliceSetApprovalDecisionService,
    ) {}

    async tryHandle(ctx: RequestContext, value: string | null): Promise<SliceSetOutcome | null> {
        const parsed = parseApprovalMessage(value);
        if (!parsed.ok) return null;
        const { event } = parsed;
        const [found] = await ctxQuery<Array<SliceSetRequestRow & { setId: number }>>(
            this.connection,
            ctx,
            FIND,
            [event.payload.approvalId, event.causationId ?? null],
        );
        if (!found) return null;
        return withAggregateLock(this.connection, ctx, setLockKey(found.setId), async txCtx => {
            const [request] = await ctxQuery<SliceSetRequestRow[]>(
                this.connection,
                txCtx,
                `SELECT ${COLUMNS} FROM external_slice_set_request r WHERE r.id = $1`,
                [found.id],
            );
            const problem = this.problemOf(event, request);
            if (problem) {
                if (problem.status === 'stale') Logger.warn(problem.reason, loggerCtx);
                return this.stored(txCtx, event, request, problem.status, problem.reason);
            }
            if (!(await this.insert(txCtx, event, request, 'applied', null))) return 'duplicate';
            const comment = lastDecisionComment(event.payload.decisions) ?? null;
            const decision = await this.decisions.applyDecision(txCtx, {
                approvalId: request.approvalRequestId,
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
                `UPDATE external_slice_set_request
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
        request: SliceSetRequestRow,
        status: 'stale' | 'rejected',
        reason: string,
    ): Promise<SliceSetOutcome> {
        return (await this.insert(ctx, event, request, status, reason)) ? status : 'duplicate';
    }

    private problemOf(
        event: ApprovalEvent,
        request: SliceSetRequestRow,
    ): { status: 'stale' | 'rejected'; reason: string } | null {
        if (
            event.entityId !== request.documentUuid ||
            event.entityVersion !== request.documentVersion
        ) {
            return {
                status: 'stale',
                reason: `Result for another revision of slice set approval ${request.approvalRequestId}`,
            };
        }
        if (request.status === 'completed') {
            return {
                status: 'rejected',
                reason: 'The slice set approval request is already completed',
            };
        }
        return null;
    }

    private async insert(
        ctx: RequestContext,
        event: ApprovalEvent,
        request: SliceSetRequestRow,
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
