import { Inject, Injectable } from '@nestjs/common';
import type { ID } from '@vendure/common/lib/shared-types';
import { HistoryEntryType } from '@vendure/common/lib/generated-types';
import { HistoryService, Order, TransactionalConnection, UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { OrderVisibilityService } from '@mivend/plugin-erp-order';
import { ctxQuery } from 'shared';

import { APPROVAL_KINDS } from '../approval-kind';
import type { ApprovalKind } from '../approval-kind';
import { CreditFactsService } from '../credit-facts.service';
import { ExternalApprovalRequestService } from '../external-approval-request.service';
import { BODY_AMOUNT_IS_CURRENT_SQL } from '../request-amount.sql';
import { CREDIT_APPROVAL_TYPE } from '../types';

export interface PrepaymentApprovalView {
    canRequest: boolean;
    state: 'waiting' | 'approved' | 'rejected' | null;
}

// Staff-only: the prepayment credit request is never sent by placement or the sweep.
@Injectable()
export class PrepaymentApprovalService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly visibility: OrderVisibilityService,
        private readonly facts: CreditFactsService,
        private readonly requests: ExternalApprovalRequestService,
        private readonly history: HistoryService,
        @Inject(APPROVAL_KINDS) private readonly kinds: ApprovalKind[],
    ) {}

    async view(ctx: RequestContext, orderId: ID): Promise<PrepaymentApprovalView> {
        const order = await this.visibleOrder(ctx, orderId);
        const state = await this.existingState(ctx, order.id);
        if (state || order.state === 'Cancelled') return { canRequest: false, state };
        const loaded = await this.facts.load(ctx, order.id, true);
        return { canRequest: loaded.required && loaded.facts.reason === 'prepayment', state: null };
    }

    async request(ctx: RequestContext, orderId: ID): Promise<PrepaymentApprovalView> {
        const order = await this.visibleOrder(ctx, orderId);
        if (order.state === 'Cancelled') throw new UserInputError('The order is cancelled');
        const existing = await this.existingState(ctx, order.id);
        if (existing) return { canRequest: false, state: existing };
        const loaded = await this.facts.load(ctx, order.id, true);
        if (loaded.required === false && loaded.managerDecision) {
            throw new UserInputError('The customer has no assigned manager');
        }
        if (!loaded.required || loaded.facts.reason !== 'prepayment') {
            throw new UserInputError('The order is not an unpaid prepayment order');
        }
        const others = new Set(
            this.kinds.map(k => k.approvalType).filter(type => type !== CREDIT_APPROVAL_TYPE),
        );
        const result = await this.requests.ensureRequested(ctx, order.id, others, true);
        if (result === 'created') {
            await this.history.createHistoryEntryForOrder(
                {
                    ctx,
                    orderId: order.id,
                    type: HistoryEntryType.ORDER_NOTE,
                    data: { note: 'Credit limit requested by staff for a prepayment order' },
                },
                false,
            );
        }
        return { canRequest: false, state: await this.existingState(ctx, order.id) };
    }

    private async visibleOrder(ctx: RequestContext, orderId: ID): Promise<Order> {
        const qb = await this.visibility.buildVisibleOrdersQuery(ctx);
        const order = await qb.andWhere(`${qb.alias}.id = :orderId`, { orderId }).getOne();
        if (!order) throw new UserInputError('Order not found');
        return order;
    }

    // A withdrawn request does not count, nor does an approved or waiting one for a changed amount; rejected or returned stays final.
    private async existingState(
        ctx: RequestContext,
        orderId: ID,
    ): Promise<PrepaymentApprovalView['state']> {
        const [row] = await ctxQuery<
            Array<{ outcome: string | null; status: string; current: boolean }>
        >(
            this.connection,
            ctx,
            `SELECT outcome, status, ${BODY_AMOUNT_IS_CURRENT_SQL} AS current FROM external_approval_request
              WHERE "orderId" = $1 AND "approvalType" = $2 AND "cancelKey" IS NULL AND status <> 'failed'
                AND "requestBody" -> 'credit' ->> 'reason' = 'prepayment'
              ORDER BY version DESC LIMIT 1`,
            [orderId, CREDIT_APPROVAL_TYPE],
        );
        if (!row) return null;
        const approved = row.outcome === 'approved' || row.status === 'not-required';
        if (!row.current && (!row.outcome || approved)) return null;
        if (approved) return 'approved';
        return row.outcome ? 'rejected' : 'waiting';
    }
}
