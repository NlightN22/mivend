import { Injectable } from '@nestjs/common';
import { EventBus, RequestContext, TransactionalConnection } from '@vendure/core';
import { withAggregateLock } from 'shared';

import { CreditTermApprovedEvent } from './credit-term.events';
import { Counterparty } from './entities/counterparty.entity';
import { CreditTermRequest } from './entities/credit-term-request.entity';

export type CreditTermOutcome = 'approved' | 'rejected' | 'returned' | 'cancelled';

export interface CreditTermDecision {
    requestId: number;
    version: number;
    outcome: CreditTermOutcome;
    comment: string | null;
    approvalId?: string | null;
}

export type CreditTermDecisionResult = { applied: true } | { applied: false; reason: string };

const MAX_REASON = 1000;

// The one place the approved extension reaches the counterparty, for internal and approvals-service requests alike.
@Injectable()
export class CreditTermApplyService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly eventBus: EventBus,
    ) {}

    withRequestLock<T>(
        ctx: RequestContext,
        requestId: number,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        return withAggregateLock(this.connection, ctx, `credit-term-request:${requestId}`, work);
    }

    async applyExtension(
        ctx: RequestContext,
        counterpartyErpId: string,
        extraDays: number,
        sourceRequestId: string,
    ): Promise<void> {
        const repo = this.connection.getRepository(ctx, Counterparty);
        const counterparty = await repo.findOneOrFail({ where: { erpId: counterpartyErpId } });
        await repo.update(counterparty.id, { creditTermOverrideExtraDays: extraDays });
        this.eventBus.publish(
            new CreditTermApprovedEvent(ctx, String(counterparty.id), extraDays, sourceRequestId),
        );
    }

    async applyDecision(
        ctx: RequestContext,
        input: CreditTermDecision,
    ): Promise<CreditTermDecisionResult> {
        return this.withRequestLock(ctx, input.requestId, async txCtx => {
            const repo = this.connection.getRepository(txCtx, CreditTermRequest);
            const row = await repo.findOneOrFail({
                where: { id: input.requestId },
                lock: { mode: 'pessimistic_write' },
            });
            if (row.status !== 'submitted') {
                return { applied: false, reason: `The request is already ${row.status}` };
            }
            if (row.version !== input.version) {
                return { applied: false, reason: 'The result is for another version' };
            }
            row.decidedAt = new Date();
            row.approvalId = input.approvalId ?? row.approvalId;
            row.statusReason = input.comment?.slice(0, MAX_REASON) ?? null;
            row.status = input.outcome;
            await repo.save(row);
            if (input.outcome === 'approved') {
                await this.applyExtension(
                    txCtx,
                    row.counterpartyErpId,
                    row.payload.requestedExtraDays,
                    row.uuid,
                );
            }
            return { applied: true };
        });
    }
}
