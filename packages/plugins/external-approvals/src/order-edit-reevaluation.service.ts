import { Inject, Injectable } from '@nestjs/common';
import { DeferredCreditAssessmentService } from '@mivend/plugin-deferred-payment';
import { SoftReservationService } from '@mivend/plugin-reservation';
import { Order, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

import { APPROVAL_KINDS } from './approval-kind';
import type { ApprovalKind } from './approval-kind';
import { blocksExport } from './approval-state';
import { ApprovalCancelService, EDIT_CANCEL_REASON } from './approval-cancel.service';
import { ExternalApprovalRequestService } from './external-approval-request.service';
import { SqlOrderFlowStore } from './order-flow.store';
import type { OrderFlowStore } from './order-flow.store';
import { stateAfter } from './order-approval-state';
import { CREDIT_APPROVAL_TYPE } from './types';

export type ReevaluationOutcome = 'requested' | 'cleared' | 'skipped';

export interface EditPlan {
    active: boolean;
    withdraw: string[];
}

export interface EditAssessment {
    stillExceeded(ctx: RequestContext, orderId: number): Promise<boolean>;
    plan(ctx: RequestContext, orderId: number, creditRequired: boolean): Promise<EditPlan>;
}

@Injectable()
export class SqlEditAssessment implements EditAssessment {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly assessment: DeferredCreditAssessmentService,
        @Inject(APPROVAL_KINDS) private readonly kinds: ApprovalKind[],
    ) {}

    // A kind is active when it needs a request or holds the order; the others are withdrawn.
    async plan(ctx: RequestContext, orderId: number, creditRequired: boolean): Promise<EditPlan> {
        const withdraw: string[] = [];
        let active = false;
        for (const kind of this.kinds) {
            const isCredit = kind.approvalType === CREDIT_APPROVAL_TYPE;
            const loaded = isCredit && !creditRequired ? null : await kind.load(ctx, orderId);
            if (loaded && (loaded.required || loaded.managerDecision)) active = true;
            else withdraw.push(kind.approvalType);
        }
        return { active, withdraw };
    }

    // The stored placement flag is stale after an edit: recompute with the service placement used.
    async stillExceeded(ctx: RequestContext, orderId: number): Promise<boolean> {
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: orderId }, relations: ['customer'] });
        if (!order) return false;
        const result = await this.assessment.assess(ctx, order);
        return result !== null && result.limitControlled && (result.exceeded || result.overdue);
    }
}

// An edited order: a changed body gets a new request version per kind, a kind no longer needed is withdrawn; with nothing required or held it is cleared.
@Injectable()
export class OrderEditReevaluationService {
    constructor(
        private readonly store: SqlOrderFlowStore,
        private readonly assessment: SqlEditAssessment,
        private readonly requests: ExternalApprovalRequestService,
        private readonly cancel: ApprovalCancelService,
        private readonly holds: SoftReservationService,
    ) {}

    reevaluate(ctx: RequestContext, orderId: number): Promise<ReevaluationOutcome> {
        return reevaluateEditedOrder(
            this.store,
            this.assessment,
            this.requests,
            this.cancel,
            this.holds,
            ctx,
            orderId,
        );
    }
}

export async function reevaluateEditedOrder(
    store: OrderFlowStore,
    assessment: EditAssessment,
    requests: Pick<ExternalApprovalRequestService, 'ensureRequested'>,
    cancel: Pick<ApprovalCancelService, 'cancelOpen'>,
    holds: Pick<SoftReservationService, 'renewHold' | 'releaseUnlessTermWaits'>,
    ctx: RequestContext,
    orderId: number,
): Promise<ReevaluationOutcome> {
    const row = await store.read(ctx, orderId);
    if (!row || row.state === 'Cancelled') return 'skipped';
    const creditRequired = row.overLimitPlaced && (await assessment.stillExceeded(ctx, orderId));
    const plan = await assessment.plan(ctx, orderId, creditRequired);
    if (plan.active) {
        if (plan.withdraw.length > 0) {
            await store.inLock(ctx, orderId, async tx => {
                for (const type of plan.withdraw) {
                    await cancel.cancelOpen(tx, orderId, EDIT_CANCEL_REASON, type);
                }
            });
        }
        const result = await requests.ensureRequested(ctx, orderId, new Set(plan.withdraw));
        // The edit restored the previous hold; a changed request gets a fresh one instead.
        if (result === 'created') await holds.renewHold(ctx, orderId);
        return 'requested';
    }
    if (row.approvalState === 'NOT_REQUIRED') return 'skipped';
    const outcome = await store.inLock(ctx, orderId, async tx => {
        const current = await store.read(tx, orderId);
        if (
            !current ||
            (!blocksExport(current.approvalState) && current.approvalState !== 'APPROVED')
        ) {
            return 'skipped' as const;
        }
        await store.write(
            tx,
            orderId,
            stateAfter(current.approvalState, 'edited-no-longer-required'),
            null,
        );
        await cancel.cancelOpen(tx, orderId, EDIT_CANCEL_REASON);
        return 'cleared' as const;
    });
    if (outcome === 'cleared') await holds.releaseUnlessTermWaits(ctx, orderId);
    return outcome;
}
