import { Injectable, Logger } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { EquipmentSettlementApplyService } from '@mivend/plugin-documents';
import { randomUUID } from 'crypto';
import { ctxQuery, withAggregateLock } from 'shared';

import { parseApprovalMessage } from '../approval-event';
import type { ApprovalEvent } from '../approval-event';
import { nonFulfilmentLockKey } from '../commitment-non-fulfilment/non-fulfilment-body';
import { ExternalApprovalResult } from '../entities/external-approval-result.entity';
import type { NewResultRow } from '../result-store';
import { lastDecisionComment } from '../result-decision';
import { loggerCtx } from '../types';
import { EQUIPMENT_SETTLEMENT_TYPE } from './equipment-settlement-body';

interface RequestRow {
    id: number;
    uuid: string;
    documentUuid: string;
    status: string;
}

const FIND = `SELECT id, uuid, "documentUuid", status FROM external_commitment_non_fulfilment_request
    WHERE "requestBody"->>'approvalType' = '${EQUIPMENT_SETTLEMENT_TYPE}'
      AND ("approvalId" = $1 OR ($2::text IS NOT NULL AND "idempotencyKey"::text = $2))
    ORDER BY COALESCE("approvalId" = $1, false) DESC LIMIT 1`;

export type EquipmentSettlementResultOutcome = 'applied' | 'stale' | 'rejected' | 'duplicate';

// Settles the annex, voids or cancels the act when Work answers; a redelivery, a foreign, a returned or a late answer changes nothing.
@Injectable()
export class EquipmentSettlementResultHandler {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly settlement: EquipmentSettlementApplyService,
    ) {}

    async tryHandle(
        ctx: RequestContext,
        value: string | null,
    ): Promise<EquipmentSettlementResultOutcome | null> {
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
                    `SELECT id, uuid, "documentUuid", status FROM external_commitment_non_fulfilment_request WHERE id = $1`,
                    [found.id],
                );
                const result = this.answerOf(event);
                const problem = !result
                    ? `The ${event.eventType} answer is not applied to a settlement act (a returned approval stays pending until Work completes it)`
                    : event.entityId !== request.documentUuid
                      ? `Result for another document than the settlement act ${request.documentUuid}`
                      : request.status === 'completed'
                        ? 'The settlement request is already completed'
                        : null;
                if (problem || !result) {
                    Logger.warn(problem ?? '', loggerCtx);
                    return this.store(txCtx, event, request, 'stale', problem);
                }
                await ctxQuery(
                    this.connection,
                    txCtx,
                    `UPDATE external_commitment_non_fulfilment_request
                        SET "approvalId" = $2, status = 'completed', outcome = $3, "decisionComment" = $4,
                            "completedAt" = now(), "updatedAt" = now() WHERE id = $1`,
                    [
                        request.id,
                        event.payload.approvalId,
                        event.payload.outcome,
                        lastDecisionComment(event.payload.decisions),
                    ],
                );
                const applied = await this.settlement.applyResult(
                    txCtx,
                    request.documentUuid,
                    result,
                );
                return applied.kind === 'ignored'
                    ? this.store(txCtx, event, request, 'stale', applied.reason)
                    : this.store(txCtx, event, request, 'applied', null);
            },
        );
    }

    private answerOf(event: ApprovalEvent): 'approved' | 'rejected' | 'cancelled' | null {
        const outcome = event.payload.outcome;
        if (event.eventType === 'approval.cancelled') return 'cancelled';
        if (event.eventType !== 'approval.completed') return null;
        return outcome === 'approved' || outcome === 'rejected' ? outcome : null;
    }

    private async store(
        ctx: RequestContext,
        event: ApprovalEvent,
        request: RequestRow,
        status: NewResultRow['status'],
        reason: string | null,
    ): Promise<EquipmentSettlementResultOutcome> {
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
        if (!(Array.isArray(result.raw) && result.raw.length > 0)) return 'duplicate';
        return status === 'applied' ? 'applied' : 'stale';
    }
}
