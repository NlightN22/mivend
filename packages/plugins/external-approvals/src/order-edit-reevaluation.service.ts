import { Inject, Injectable } from '@nestjs/common';
import { DeferredCreditAssessmentService } from '@mivend/plugin-deferred-payment';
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

export interface EditAssessment {
    stillExceeded(ctx: RequestContext, orderId: number): Promise<boolean>;
    otherKindRequired(ctx: RequestContext, orderId: number): Promise<boolean>;
}

@Injectable()
export class SqlEditAssessment implements EditAssessment {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly assessment: DeferredCreditAssessmentService,
        @Inject(APPROVAL_KINDS) private readonly kinds: ApprovalKind[],
    ) {}

    async otherKindRequired(ctx: RequestContext, orderId: number): Promise<boolean> {
        for (const kind of this.kinds) {
            if (kind.approvalType === CREDIT_APPROVAL_TYPE) continue;
            if ((await kind.load(ctx, orderId)).required) return true;
        }
        return false;
    }

    // The stored placement flag is stale after an edit: recompute with the service placement used.
    async stillExceeded(ctx: RequestContext, orderId: number): Promise<boolean> {
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: orderId }, relations: ['customer'] });
        if (!order) return false;
        const result = await this.assessment.assess(ctx, order);
        return result !== null && result.limitControlled && result.exceeded;
    }
}

// An edited order: a changed body gets a new request version per kind; when no kind is required any more it is cleared.
@Injectable()
export class OrderEditReevaluationService {
    constructor(
        private readonly store: SqlOrderFlowStore,
        private readonly assessment: SqlEditAssessment,
        private readonly requests: ExternalApprovalRequestService,
        private readonly cancel: ApprovalCancelService,
    ) {}

    reevaluate(ctx: RequestContext, orderId: number): Promise<ReevaluationOutcome> {
        return reevaluateEditedOrder(
            this.store,
            this.assessment,
            this.requests,
            this.cancel,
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
    ctx: RequestContext,
    orderId: number,
): Promise<ReevaluationOutcome> {
    const row = await store.read(ctx, orderId);
    if (!row || row.state === 'Cancelled') return 'skipped';
    const creditRequired = row.overLimitPlaced && (await assessment.stillExceeded(ctx, orderId));
    if (creditRequired || (await assessment.otherKindRequired(ctx, orderId))) {
        await requests.ensureRequested(ctx, orderId);
        return 'requested';
    }
    if (row.approvalState === 'NOT_REQUIRED') return 'skipped';
    return store.inLock(ctx, orderId, async tx => {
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
}
