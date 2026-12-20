import { Injectable, Optional } from '@nestjs/common';
import { EventBus, RequestContext, TransactionalConnection } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';

import type { RebateSettlement } from './entities/rebate-settlement.entity';
import type { RebateApprovalOutcome } from './rebate-approval.service';
import { assertOpen, saveReviewed, withSettlementLock } from './rebate-review-context';
import { RebateReviewError } from './rebate-review-error';
import { RebatePaymentPort } from './rebate-payment-port';
import { assertNoOverdueDebt } from './rebate-settlement-debt';
import { assertRecipientInPartner } from './rebate-settlement-recipient';
import { RebateSettlementApprovalPort } from './rebate-settlement-approval.port';
import { RebateSettlementConfirmedEvent } from './rebate-settlement-confirmed.event';

export interface RebateSettlementDecision {
    settlementUuid: string;
    // The revision that was filed.
    version: number;
    outcome: RebateApprovalOutcome;
    comment: string | null;
}

export type RebateSettlementDecisionResult = { applied: true } | { applied: false; reason: string };

// The only way to a confirmed settlement: the approvals service decides, nothing is confirmed locally.
@Injectable()
export class RebateSettlementApprovalService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly eventBus: EventBus,
        private readonly port: RebateSettlementApprovalPort,
        private readonly accessScope: AccessScopeService,
        @Optional() private readonly payments?: RebatePaymentPort,
    ) {}

    withLock<T>(
        ctx: RequestContext,
        uuid: string,
        work: (txCtx: RequestContext, settlement: RebateSettlement) => Promise<T>,
    ): Promise<T> {
        return withSettlementLock(this.connection, ctx, uuid, work);
    }

    // The request and the status move in one transaction, so a double click files one version.
    async submit(ctx: RequestContext, uuid: string, revision: number): Promise<void> {
        const initiatorErpId = await this.accessScope.getActorErpId(ctx);
        if (!initiatorErpId) throw new RebateReviewError('NO_ERP_ID');
        await this.withLock(ctx, uuid, async (txCtx, settlement) => {
            assertOpen(settlement, revision);
            const payable = settlement.amount + settlement.adjustmentAmount;
            if (payable <= 0) throw new RebateReviewError('NOTHING_PAYABLE');
            await assertRecipientInPartner(this.connection, txCtx, uuid);
            await assertNoOverdueDebt(this.connection, txCtx, this.payments, uuid);
            settlement.status = 'approval';
            settlement.reviewNote = null;
            await saveReviewed(this.connection, txCtx, settlement, ctx);
            await this.port.enqueue(txCtx, { settlementUuid: uuid, initiatorErpId });
        });
    }

    applyDecision(
        ctx: RequestContext,
        input: RebateSettlementDecision,
    ): Promise<RebateSettlementDecisionResult> {
        return this.withLock(ctx, input.settlementUuid, async (txCtx, settlement) => {
            if (settlement.status !== 'approval') {
                return { applied: false, reason: `The settlement is already ${settlement.status}` };
            }
            if (settlement.revision !== input.version) {
                return { applied: false, reason: 'The result is for another version' };
            }
            const approved = input.outcome === 'approved';
            settlement.status = approved ? 'confirmed' : 'returned';
            settlement.reviewNote = approved ? null : input.comment;
            await saveReviewed(this.connection, txCtx, settlement, ctx);
            if (approved) {
                await this.eventBus.publish(
                    new RebateSettlementConfirmedEvent(txCtx, settlement.uuid),
                );
            }
            return { applied: true };
        });
    }
}
