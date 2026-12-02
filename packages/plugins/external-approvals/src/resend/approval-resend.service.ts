import { Injectable } from '@nestjs/common';
import type { ID } from '@vendure/common/lib/shared-types';
import { HistoryEntryType } from '@vendure/common/lib/generated-types';
import { HistoryService, Order, TransactionalConnection, UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { OrderVisibilityService } from '@mivend/plugin-erp-order';
import { ctxQueryBounded } from 'shared';

import { ExternalApprovalRequestService } from '../external-approval-request.service';
import { CREDIT_APPROVAL_TYPE } from '../types';

// Staff action: a failed request becomes the next version (new idempotency key); a second click finds a queued one and does nothing.
@Injectable()
export class ApprovalResendService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly visibility: OrderVisibilityService,
        private readonly requests: ExternalApprovalRequestService,
        private readonly history: HistoryService,
    ) {}

    async resend(ctx: RequestContext, orderId: ID): Promise<boolean> {
        const qb = await this.visibility.buildVisibleOrdersQuery(ctx);
        const order: Order | null = await qb
            .andWhere(`${qb.alias}.id = :orderId`, { orderId })
            .getOne();
        if (!order) throw new UserInputError('Order not found');
        if (order.state === 'Cancelled') throw new UserInputError('The order is cancelled');
        const [failed] = await ctxQueryBounded<{ prepayment: boolean }>(
            this.connection,
            ctx,
            `SELECT bool_or("approvalType" = $2 AND "requestBody" -> 'credit' ->> 'reason' = 'prepayment') AS prepayment
               FROM external_approval_request r
              WHERE r."orderId" = $1 AND r.status = 'failed' AND r."cancelKey" IS NULL
                AND r.version = (SELECT max(m.version) FROM external_approval_request m
                                  WHERE m."orderId" = r."orderId" AND m."approvalType" = r."approvalType")
              HAVING count(*) > 0`,
            [order.id, CREDIT_APPROVAL_TYPE],
            1,
        );
        if (!failed) return false;
        const result = await this.requests.ensureRequested(
            ctx,
            order.id,
            new Set(),
            failed.prepayment === true,
        );
        if (result !== 'created') return false;
        await this.history.createHistoryEntryForOrder(
            {
                ctx,
                orderId: order.id,
                type: HistoryEntryType.ORDER_NOTE,
                data: { note: 'Failed approval request resent by staff' },
            },
            false,
        );
        return true;
    }
}
