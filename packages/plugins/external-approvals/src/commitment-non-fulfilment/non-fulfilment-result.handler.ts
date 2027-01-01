import { Injectable, Logger } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { SpecialTermsFreezeService } from '@mivend/plugin-price-entry';
import { randomUUID } from 'crypto';
import { ctxQuery, withAggregateLock } from 'shared';

import { parseApprovalMessage } from '../approval-event';
import type { ApprovalEvent } from '../approval-event';
import { ExternalApprovalResult } from '../entities/external-approval-result.entity';
import type { NewResultRow } from '../result-store';
import { lastDecisionComment } from '../result-decision';
import { loggerCtx } from '../types';
import { nonFulfilmentLockKey } from './non-fulfilment-body';

interface RequestRow {
    id: number;
    uuid: string;
    documentUuid: string;
    documentVersion: number;
    status: string;
    freezeState: string | null;
}

const COLUMNS = `id, uuid, "documentUuid", "documentVersion", status, "freezeState"`;
const FIND = `SELECT ${COLUMNS} FROM external_commitment_non_fulfilment_request
    WHERE "requestBody"->>'approvalType' IS DISTINCT FROM 'equipment.settlement'
      AND ("approvalId" = $1 OR ($2::text IS NOT NULL AND "idempotencyKey"::text = $2))
    ORDER BY COALESCE("approvalId" = $1, false) DESC, "documentVersion" DESC LIMIT 1`;

export type NonFulfilmentResultOutcome = 'applied' | 'stale' | 'rejected' | 'duplicate';

type FreezeState = 'frozen' | 'restored' | 'ended';
const FREEZE_METHOD = { frozen: 'freeze', restored: 'restore', ended: 'end' } as const;

// Forgiven or cancelled restores the frozen discount, rejected ends it, a cancel superseded by a newer approval keeps it frozen.
function freezeStateOf(event: ApprovalEvent): FreezeState | null {
    if (event.eventType === 'approval.cancelled') {
        return event.payload.supersededBy ? 'frozen' : 'restored';
    }
    if (event.eventType !== 'approval.completed') return null;
    return event.payload.outcome === 'approved' ? 'restored' : 'ended';
}

// Records the answer of the approval on the request row and moves only the special terms given against that commitment.
@Injectable()
export class NonFulfilmentResultHandler {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly freezes: SpecialTermsFreezeService,
    ) {}

    async tryHandle(
        ctx: RequestContext,
        value: string | null,
    ): Promise<NonFulfilmentResultOutcome | null> {
        const parsed = parseApprovalMessage(value);
        if (!parsed.ok) return null;
        const { event } = parsed;
        const [found] = await ctxQuery<RequestRow[]>(this.connection, ctx, FIND, [
            event.payload.approvalId,
            event.causationId ?? null,
        ]);
        if (!found) return null;
        return withAggregateLock(
            this.connection,
            ctx,
            nonFulfilmentLockKey(found.documentUuid),
            async txCtx => {
                const [request] = await ctxQuery<RequestRow[]>(
                    this.connection,
                    txCtx,
                    `SELECT ${COLUMNS} FROM external_commitment_non_fulfilment_request WHERE id = $1`,
                    [found.id],
                );
                const problem = this.problemOf(event, request);
                if (problem) {
                    if (problem.status === 'stale') Logger.warn(problem.reason, loggerCtx);
                    return this.stored(txCtx, event, request, problem.status, problem.reason);
                }
                const state =
                    freezeStateOf(event) === 'frozen' && request.freezeState !== 'frozen'
                        ? null
                        : freezeStateOf(event);
                await ctxQuery(
                    this.connection,
                    txCtx,
                    `UPDATE external_commitment_non_fulfilment_request
                        SET "approvalId" = $2, status = 'completed', outcome = $3, "decisionComment" = $4,
                            "freezeState" = COALESCE($5, "freezeState"), "completedAt" = now(), "updatedAt" = now() WHERE id = $1`,
                    [
                        request.id,
                        event.payload.approvalId,
                        event.payload.outcome,
                        lastDecisionComment(event.payload.decisions),
                        state,
                    ],
                );
                if (state) await this.freezes[FREEZE_METHOD[state]](txCtx, request.documentUuid);
                return (await this.insert(txCtx, event, request, 'applied', null))
                    ? 'applied'
                    : 'duplicate';
            },
        );
    }

    private problemOf(
        event: ApprovalEvent,
        request: RequestRow,
    ): { status: 'stale' | 'rejected'; reason: string } | null {
        if (
            event.entityId !== request.documentUuid ||
            event.entityVersion !== request.documentVersion
        ) {
            return {
                status: 'stale',
                reason: `Result for another version of the non-fulfilment request of ${request.documentUuid}`,
            };
        }
        if (request.status === 'completed') {
            return {
                status: 'rejected',
                reason: 'The non-fulfilment request is already completed',
            };
        }
        return null;
    }

    private stored(
        ctx: RequestContext,
        event: ApprovalEvent,
        request: RequestRow,
        status: 'stale' | 'rejected',
        reason: string,
    ): Promise<NonFulfilmentResultOutcome> {
        return this.insert(ctx, event, request, status, reason).then(inserted =>
            inserted ? status : 'duplicate',
        );
    }

    private async insert(
        ctx: RequestContext,
        event: ApprovalEvent,
        request: RequestRow,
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
