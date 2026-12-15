import { Injectable, Logger } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { parseApprovalMessage } from '../approval-event';
import type { ApprovalEvent } from '../approval-event';
import { ExternalApprovalResult } from '../entities/external-approval-result.entity';
import type { NewResultRow } from '../result-store';
import { lastDecisionComment } from '../result-decision';
import { loggerCtx } from '../types';
import { RebateDocuments } from './rebate-document';

interface RebateAgreementRequestRow {
    id: number;
    uuid: string;
    documentUuid: string;
    documentVersion: number;
    status: string;
    requestBody: Record<string, unknown>;
}

const COLUMNS = `id, uuid, "documentUuid", "documentVersion", status, "requestBody"`;
const FIND = `SELECT ${COLUMNS} FROM external_rebate_agreement_approval_request
    WHERE "approvalId" = $1
       OR ($2::text IS NOT NULL AND "idempotencyKey"::text = $2)
    ORDER BY COALESCE("approvalId" = $1, false) DESC, "documentVersion" DESC LIMIT 1`;

export type RebateAgreementResultOutcome = 'applied' | 'stale' | 'rejected' | 'duplicate';

// The result of a rebate agreement, mass program or settlement approval; null for any other approval, so the next handler takes it.
@Injectable()
export class RebateAgreementResultHandler {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly documents: RebateDocuments,
    ) {}

    async tryHandle(
        ctx: RequestContext,
        value: string | null,
    ): Promise<RebateAgreementResultOutcome | null> {
        const parsed = parseApprovalMessage(value);
        if (!parsed.ok) return null;
        const { event } = parsed;
        const [found] = await ctxQuery<RebateAgreementRequestRow[]>(this.connection, ctx, FIND, [
            event.payload.approvalId,
            event.causationId ?? null,
        ]);
        if (!found) return null;
        const document = this.documents.of(found);
        return document.withLock(ctx, async txCtx => {
            const [request] = await ctxQuery<RebateAgreementRequestRow[]>(
                this.connection,
                txCtx,
                `SELECT ${COLUMNS} FROM external_rebate_agreement_approval_request WHERE id = $1`,
                [found.id],
            );
            const problem = this.problemOf(event, request, document.label);
            if (problem) {
                if (problem.status === 'stale') Logger.warn(problem.reason, loggerCtx);
                return this.stored(txCtx, event, request, problem.status, problem.reason);
            }
            const comment = lastDecisionComment(event.payload.decisions) ?? null;
            const decision = await document.apply(
                txCtx,
                event.payload.outcome,
                event.payload.approvalId,
                comment,
            );
            if (!decision.applied) {
                const reason = `Decision ignored: ${decision.reason}`;
                await this.touch(txCtx, request, event, 'stale', reason, comment);
                return this.stored(txCtx, event, request, 'stale', reason);
            }
            if (!(await this.insert(txCtx, event, request, 'applied', null))) return 'duplicate';
            const outcome = decision.invalidated ? 'invalidated' : event.payload.outcome;
            const reason = decision.invalidated ?? null;
            await this.touch(txCtx, request, event, outcome, reason, comment);
            return 'applied';
        });
    }

    private async touch(
        ctx: RequestContext,
        request: RebateAgreementRequestRow,
        event: ApprovalEvent,
        outcome: string | null,
        reason: string | null,
        comment: string | null,
    ): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_rebate_agreement_approval_request
                SET "approvalId" = $2, "lastError" = COALESCE($4, "lastError"),
                    "decisionComment" = COALESCE($5, "decisionComment"),
                    status = CASE WHEN $3::text IS NULL THEN status ELSE 'completed' END,
                    outcome = COALESCE($3, outcome),
                    "completedAt" = CASE WHEN $3::text IS NULL THEN "completedAt" ELSE now() END,
                    "updatedAt" = now()
              WHERE id = $1`,
            [request.id, event.payload.approvalId, outcome, reason, comment],
        );
    }

    private stored(
        ctx: RequestContext,
        event: ApprovalEvent,
        request: RebateAgreementRequestRow,
        status: 'stale' | 'rejected',
        reason: string,
    ): Promise<RebateAgreementResultOutcome> {
        return this.insert(ctx, event, request, status, reason).then(inserted =>
            inserted ? status : 'duplicate',
        );
    }

    private problemOf(
        event: ApprovalEvent,
        request: RebateAgreementRequestRow,
        label: string,
    ): { status: 'stale' | 'rejected'; reason: string } | null {
        if (
            event.entityId !== request.documentUuid ||
            event.entityVersion !== request.documentVersion
        ) {
            return {
                status: 'stale',
                reason: `Result for another version of ${label} ${request.documentUuid}`,
            };
        }
        if (request.status === 'completed') {
            return {
                status: 'rejected',
                reason: `The ${label} request is already completed`,
            };
        }
        return null;
    }

    private async insert(
        ctx: RequestContext,
        event: ApprovalEvent,
        request: RebateAgreementRequestRow,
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
