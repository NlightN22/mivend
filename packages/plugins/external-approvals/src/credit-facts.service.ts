import { Injectable, Logger } from '@nestjs/common';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { OpenDeferredExposureService } from '@mivend/plugin-deferred-payment';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { PLACEMENT_KEY, ctxQuery } from 'shared';

import type { ApprovalState } from './approval-state';
import { OverdueDaysAdapter } from './overdue-days.adapter';
import { loggerCtx } from './types';
import type { CreditFacts } from './types';

export const LATEST_PLACEMENT_SQL = `(SELECT p.metadata::jsonb FROM payment p
    WHERE p."orderId" = o.id AND p.state NOT IN ('Cancelled', 'Declined', 'Error')
      AND p.metadata::jsonb ? '${PLACEMENT_KEY}'
    ORDER BY p."createdAt" DESC, p.id DESC LIMIT 1)`;

export const OVER_LIMIT_PLACEMENT_SQL = `(${LATEST_PLACEMENT_SQL} -> 'public' ->> 'creditLimitExceeded') = 'true'
    AND (${LATEST_PLACEMENT_SQL} -> '${PLACEMENT_KEY}' ->> 'route') = 'manager-confirmation'`;

export type CreditFactsResult =
    | { required: false; reason: string }
    | { required: true; facts: CreditFacts; approvalState: ApprovalState; orderId: number };

interface OrderRow {
    id: number;
    code: string;
    state: string;
    currencyCode: string;
    total: number;
    uuid: string | null;
    customerId: number | null;
    approvalState: ApprovalState;
    overLimit: boolean;
}

@Injectable()
export class CreditFactsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterparties: CounterpartyService,
        private readonly exposure: OpenDeferredExposureService,
        private readonly overdue: OverdueDaysAdapter,
    ) {}

    async load(ctx: RequestContext, orderId: number | string): Promise<CreditFactsResult> {
        const [order] = await ctxQuery<OrderRow[]>(
            this.connection,
            ctx,
            `SELECT o.id, o.code, o.state, o."currencyCode", o."customerId",
                    (o."subTotalWithTax" + o."shippingWithTax") AS total,
                    o."customFieldsUuid" AS uuid, o."customFieldsApprovalstate" AS "approvalState",
                    COALESCE(${OVER_LIMIT_PLACEMENT_SQL}, false) AS "overLimit"
               FROM "order" o WHERE o.id = $1`,
            [orderId],
        );
        if (!order || order.state === 'Cancelled' || !order.overLimit || !order.customerId) {
            return { required: false, reason: 'not an over-limit placement' };
        }
        if (!order.uuid) return { required: false, reason: 'order has no uuid' };
        const counterparty = await this.counterparties.getForCustomer(ctx, order.customerId);
        if (!counterparty) return { required: false, reason: 'no counterparty' };
        if (!(Number(counterparty.creditLimit) > 0)) {
            return { required: false, reason: 'no credit limit (prepayment)' };
        }
        if (!counterparty.managerErpId) {
            Logger.warn(
                `Order ${order.code} is over the limit but the customer has no assigned manager: no approval request`,
                loggerCtx,
            );
            return { required: false, reason: 'no assigned manager' };
        }
        const open = await this.exposure.sumUnconfirmedRubles(ctx, counterparty.id, order.id);
        return {
            required: true,
            orderId: order.id,
            approvalState: order.approvalState,
            facts: {
                orderUuid: order.uuid,
                orderCode: order.code,
                currency: order.currencyCode,
                orderTotalKopecks: Number(order.total),
                counterpartyErpId: counterparty.erpId,
                counterpartyName: counterparty.legalName || counterparty.shortName,
                managerErpId: counterparty.managerErpId,
                creditLimitRubles: Number(counterparty.creditLimit),
                creditBalanceRubles: Number(counterparty.creditBalance),
                openUnconfirmedRubles: open,
                overdueDays: await this.overdue.daysFor(ctx, String(counterparty.id)),
            },
        };
    }
}
