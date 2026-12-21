import { Injectable, Logger } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { TradingPointDecisionService } from '@mivend/plugin-counterparty';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { parseApprovalMessage } from '../approval-event';
import type { ApprovalEvent } from '../approval-event';
import { ExternalApprovalResult } from '../entities/external-approval-result.entity';
import type { NewResultRow } from '../result-store';
import { lastDecisionComment } from '../result-decision';
import { loggerCtx } from '../types';

interface PointRequestRow {
    id: number;
    uuid: string;
    changeId: number;
    documentUuid: string;
    status: string;
}

const COLUMNS = `id, uuid, "changeId", "documentUuid", status`;
const FIND = `SELECT ${COLUMNS} FROM external_trading_point_approval_request
    WHERE "approvalId" = $1
       OR ($2::text IS NOT NULL AND "idempotencyKey"::text = $2)
    ORDER BY COALESCE("approvalId" = $1, false) DESC LIMIT 1`;

export type TradingPointResultOutcome = 'applied' | 'stale' | 'rejected' | 'duplicate';

// The result of a trading point change approval; null when the approval is of another kind.
@Injectable()
export class TradingPointResultHandler {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly decisions: TradingPointDecisionService,
    ) {}

    async tryHandle(
        ctx: RequestContext,
        value: string | null,
    ): Promise<TradingPointResultOutcome | null> {
        const parsed = parseApprovalMessage(value);
        if (!parsed.ok) return null;
        const { event } = parsed;
        const [found] = await ctxQuery<PointRequestRow[]>(this.connection, ctx, FIND, [
            event.payload.approvalId,
            event.causationId ?? null,
        ]);
        if (!found) return null;
        return this.decisions.withChangeLock(ctx, found.changeId, async txCtx => {
            const [request] = await ctxQuery<PointRequestRow[]>(
                this.connection,
                txCtx,
                `SELECT ${COLUMNS} FROM external_trading_point_approval_request WHERE id = $1`,
                [found.id],
            );
            const problem = this.problemOf(event, request);
            if (problem) {
                if (problem.status === 'stale') Logger.warn(problem.reason, loggerCtx);
                return this.stored(txCtx, event, request, problem.status, problem.reason);
            }
            const applied = await this.decisions.decide(txCtx, {
                changeId: request.changeId,
                approved: event.payload.outcome === 'approved',
                comment: lastDecisionComment(event.payload.decisions) ?? null,
            });
            if (!applied) {
                const reason = 'Decision ignored: the change is no longer pending';
                await this.touch(txCtx, request, event, null, reason);
                return this.stored(txCtx, event, request, 'stale', reason);
            }
            if (!(await this.insert(txCtx, event, request, 'applied', null))) return 'duplicate';
            await this.touch(txCtx, request, event, event.payload.outcome, null);
            return 'applied';
        });
    }

    private async touch(
        ctx: RequestContext,
        request: PointRequestRow,
        event: ApprovalEvent,
        outcome: string | null,
        reason: string | null,
    ): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_trading_point_approval_request
                SET "approvalId" = $2, "lastError" = COALESCE($4, "lastError"),
                    status = CASE WHEN $3::text IS NULL THEN status ELSE 'completed' END,
                    outcome = COALESCE($3, outcome),
                    "completedAt" = CASE WHEN $3::text IS NULL THEN "completedAt" ELSE now() END,
                    "updatedAt" = now()
              WHERE id = $1`,
            [request.id, event.payload.approvalId, outcome, reason],
        );
    }

    private stored(
        ctx: RequestContext,
        event: ApprovalEvent,
        request: PointRequestRow,
        status: 'stale' | 'rejected',
        reason: string,
    ): Promise<TradingPointResultOutcome> {
        return this.insert(ctx, event, request, status, reason).then(inserted =>
            inserted ? status : 'duplicate',
        );
    }

    private problemOf(
        event: ApprovalEvent,
        request: PointRequestRow,
    ): { status: 'stale' | 'rejected'; reason: string } | null {
        if (event.entityId !== request.documentUuid || event.entityVersion !== 1) {
            return {
                status: 'stale',
                reason: `Result for another version of trading point change ${request.changeId}`,
            };
        }
        if (request.status === 'completed') {
            return {
                status: 'rejected',
                reason: 'The trading point change is already completed',
            };
        }
        return null;
    }

    private async insert(
        ctx: RequestContext,
        event: ApprovalEvent,
        request: PointRequestRow,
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
