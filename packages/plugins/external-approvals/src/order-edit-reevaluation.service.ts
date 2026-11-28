import { Injectable } from '@nestjs/common';
import { DeferredCreditAssessmentService } from '@mivend/plugin-deferred-payment';
import { Order, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

import { blocksExport } from './approval-state';
import { ExternalApprovalRequestService } from './external-approval-request.service';
import { SqlOrderFlowStore } from './order-flow.store';
import type { OrderFlowStore } from './order-flow.store';
import { stateAfter } from './order-approval-state';

export type ReevaluationOutcome = 'requested' | 'cleared' | 'skipped';

export interface EditAssessment {
    stillExceeded(ctx: RequestContext, orderId: number): Promise<boolean>;
}

@Injectable()
export class SqlEditAssessment implements EditAssessment {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly assessment: DeferredCreditAssessmentService,
    ) {}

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

// An order held for credit that changed: a new body gets a new request version, an order that no longer exceeds is cleared.
@Injectable()
export class OrderEditReevaluationService {
    constructor(
        private readonly store: SqlOrderFlowStore,
        private readonly assessment: SqlEditAssessment,
        private readonly requests: ExternalApprovalRequestService,
    ) {}

    reevaluate(ctx: RequestContext, orderId: number): Promise<ReevaluationOutcome> {
        return reevaluateEditedOrder(this.store, this.assessment, this.requests, ctx, orderId);
    }
}

export async function reevaluateEditedOrder(
    store: OrderFlowStore,
    assessment: EditAssessment,
    requests: Pick<ExternalApprovalRequestService, 'ensureRequested'>,
    ctx: RequestContext,
    orderId: number,
): Promise<ReevaluationOutcome> {
    const row = await store.read(ctx, orderId);
    if (!row || row.state === 'Cancelled' || !row.overLimitPlaced) return 'skipped';
    if (await assessment.stillExceeded(ctx, orderId)) {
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
        return 'cleared' as const;
    });
}
