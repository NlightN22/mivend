import { Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { SpecialTermsFreezeService } from '@mivend/plugin-price-entry';
import { ctxQuery, withAggregateLock } from 'shared';

import { ApprovalsClient } from '../approvals.client';
import { ApprovalsClientError } from '../approvals-errors';
import { planPlanOutcome } from '../plan/plan-request-sender.service';
import { mapResponse } from '../response-mapping';
import type { ApprovalsOutcome } from '../response-mapping';
import { loggerCtx } from '../types';
import {
    EquipmentSettlementFailureService,
    isEquipmentSettlementBody,
} from '../equipment-settlement/equipment-settlement-failure.service';
import { nonFulfilmentLockKey } from './non-fulfilment-body';

const BATCH_SIZE = 10;
const LEASE_MS = 5 * 60_000;

interface ClaimedRequest {
    id: number;
    documentUuid: string;
    idempotencyKey: string;
    requestBody: Record<string, unknown>;
    retryCount: number;
    firstFailedAt: Date | null;
}

type Plan = ReturnType<typeof planPlanOutcome>;

// Claim and record are two short transactions; the HTTP call happens between them with no lock held.
@Injectable()
export class NonFulfilmentSenderService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly client: ApprovalsClient,
        private readonly requestContextService: RequestContextService,
        private readonly freezes: SpecialTermsFreezeService,
        private readonly equipmentFailures: EquipmentSettlementFailureService,
    ) {}

    async processDue(): Promise<{ claimed: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const rows = await this.claimDue(ctx, new Date());
        for (const row of rows) {
            const plan = planPlanOutcome(row, await this.send(row), new Date());
            await this.record(ctx, row, this.refuseNotRequired(row, plan));
        }
        return { claimed: rows.length };
    }

    // Work never answers not-required for an equipment settlement: keep it visible as failed instead of completing it as approved.
    private refuseNotRequired(row: ClaimedRequest, plan: Plan): Plan {
        if (plan.status !== 'completed' || !isEquipmentSettlementBody(row.requestBody)) return plan;
        return {
            ...plan,
            status: 'failed',
            decision: 'returned',
            httpStatus: 200,
            lastError: 'Work answered not-required for equipment.settlement, which it never does',
        };
    }

    private claimDue(ctx: RequestContext, now: Date): Promise<ClaimedRequest[]> {
        return this.connection.withTransaction(ctx, txCtx =>
            ctxQuery<ClaimedRequest[]>(
                this.connection,
                txCtx,
                `WITH due AS (
                    SELECT id FROM external_commitment_non_fulfilment_request
                     WHERE status IN ('queued', 'sent') AND "nextRetryAt" <= $1
                     ORDER BY "nextRetryAt" ASC LIMIT ${BATCH_SIZE} FOR UPDATE SKIP LOCKED),
                 claimed AS (
                 UPDATE external_commitment_non_fulfilment_request r
                    SET status = 'sent', "nextRetryAt" = $2, "updatedAt" = now()
                   FROM due WHERE r.id = due.id
                 RETURNING r.id, r."documentUuid", r."idempotencyKey", r."requestBody", r."retryCount", r."firstFailedAt")
                 SELECT * FROM claimed`,
                [now, new Date(now.getTime() + LEASE_MS)],
            ),
        );
    }

    private async send(row: ClaimedRequest): Promise<ApprovalsOutcome> {
        try {
            const response = await this.client.createApproval(row.requestBody, row.idempotencyKey);
            return mapResponse(response.status, response.body);
        } catch (error) {
            const text =
                error instanceof ApprovalsClientError
                    ? `${error.kind}: ${error.message}`
                    : 'unexpected error while sending';
            Logger.warn(
                `Non-fulfilment request ${row.idempotencyKey} not delivered: ${text}`,
                loggerCtx,
            );
            return { kind: 'retry', httpStatus: null, error: text };
        }
    }

    // An answer for a row the result handler has completed meanwhile is dropped by the status guard.
    private record(ctx: RequestContext, row: ClaimedRequest, plan: Plan): Promise<void> {
        return withAggregateLock(
            this.connection,
            ctx,
            nonFulfilmentLockKey(row.documentUuid),
            async txCtx => {
                const updated = await ctxQuery<Array<{ id: number }>>(
                    this.connection,
                    txCtx,
                    `WITH u AS (UPDATE external_commitment_non_fulfilment_request
                        SET status = $2, "approvalId" = COALESCE($3, "approvalId"), "httpStatus" = $4,
                            "lastError" = $5, "retryCount" = $6, "nextRetryAt" = $7, "firstFailedAt" = $8,
                            "sentAt" = CASE WHEN $9 THEN now() ELSE "sentAt" END,
                            outcome = CASE WHEN $10::text IS NULL THEN outcome ELSE $10 END,
                            "completedAt" = CASE WHEN $10::text IS NULL THEN "completedAt" ELSE now() END,
                            "updatedAt" = now()
                      WHERE id = $1 AND status = 'sent' RETURNING id)
                     SELECT id FROM u`,
                    [
                        row.id,
                        plan.status,
                        plan.approvalId,
                        plan.httpStatus,
                        plan.lastError,
                        plan.retryCount,
                        plan.nextRetryAt,
                        plan.firstFailedAt,
                        plan.sent,
                        plan.status === 'completed' ? plan.decision : null,
                    ],
                );
                if (updated.length > 0 && plan.status === 'accepted' && plan.approvalId) {
                    const frozen = await this.freezes.freeze(txCtx, row.documentUuid);
                    if (frozen > 0) {
                        await ctxQuery(
                            this.connection,
                            txCtx,
                            `UPDATE external_commitment_non_fulfilment_request SET "freezeState" = 'frozen' WHERE id = $1`,
                            [row.id],
                        );
                    }
                }
                if (plan.status === 'failed') {
                    Logger.warn(
                        `Non-fulfilment request of ${row.documentUuid} failed: ${plan.lastError}`,
                        loggerCtx,
                    );
                    if (updated.length > 0 && isEquipmentSettlementBody(row.requestBody)) {
                        await this.equipmentFailures.onFailed(
                            txCtx,
                            row.documentUuid,
                            plan.httpStatus,
                            plan.lastError,
                        );
                    }
                }
            },
        );
    }
}
