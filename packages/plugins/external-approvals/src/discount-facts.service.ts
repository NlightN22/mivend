import { Injectable, Logger } from '@nestjs/common';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { OrderManualDiscountFactsService } from '@mivend/plugin-price-entry';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';
import type { ApprovalReasonCode } from 'shared';

import type { ApprovalState } from './approval-state';
import { kopecksToDecimal } from './credit-request-body';
import {
    DISCOUNT_NO_MANAGER_CODE,
    DISCOUNT_NO_PRODUCT_ID_CODE,
    chooseInitiator,
} from './discount-facts';
import type { DiscountFacts } from './discount-facts';
import { percentOf } from './discount-request-body';
import { loggerCtx } from './types';

export type DiscountLoad =
    | { outcome: 'none'; reason: string }
    | {
          outcome: 'decision';
          orderId: number;
          approvalState: ApprovalState;
          approvalReason: string | null;
          code: ApprovalReasonCode;
      }
    | {
          outcome: 'request';
          orderId: number;
          orderUuid: string;
          approvalState: ApprovalState;
          approvalReason: string | null;
          facts: DiscountFacts;
      };

interface OrderRow {
    id: number;
    code: string;
    state: string;
    currencyCode: string;
    customerId: number | null;
    uuid: string | null;
    approvalState: ApprovalState;
    approvalReason: string | null;
}

// Whether the discount is over a limit is Work's decision; only the manual discount lines are collected here.
@Injectable()
export class DiscountFactsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterparties: CounterpartyService,
        private readonly manualDiscounts: OrderManualDiscountFactsService,
    ) {}

    async load(ctx: RequestContext, orderId: number | string): Promise<DiscountLoad> {
        const [order] = await ctxQuery<OrderRow[]>(
            this.connection,
            ctx,
            `SELECT o.id, o.code, o.state, o."currencyCode", o."customerId", o."customFieldsUuid" AS uuid,
                    o."customFieldsApprovalstate" AS "approvalState", o."customFieldsApprovalreason" AS "approvalReason"
               FROM "order" o WHERE o.id = $1`,
            [orderId],
        );
        if (!order || order.state === 'Cancelled') {
            return { outcome: 'none', reason: 'order is not eligible' };
        }
        const manual = (await this.manualDiscounts.forOrder(ctx, order.id)).filter(
            l => percentOf(kopecksToDecimal(l.reference), kopecksToDecimal(l.effective)) > 0,
        );
        if (manual.length === 0) return { outcome: 'none', reason: 'no manual discount' };
        const hold = (code: ApprovalReasonCode): DiscountLoad => ({
            outcome: 'decision',
            orderId: order.id,
            approvalState: order.approvalState,
            approvalReason: order.approvalReason,
            code,
        });
        if (manual.some(l => !l.productErpId)) return hold(DISCOUNT_NO_PRODUCT_ID_CODE);
        const counterparty = order.customerId
            ? await this.counterparties.getForCustomer(ctx, order.customerId)
            : null;
        const initiatorErpId = chooseInitiator(manual, counterparty?.managerErpId ?? null);
        if (!order.uuid || !initiatorErpId) {
            Logger.warn(
                `Order ${order.code} has a manual discount but no initiator is known (no setter, no assigned manager): held`,
                loggerCtx,
            );
            return hold(DISCOUNT_NO_MANAGER_CODE);
        }
        return {
            outcome: 'request',
            orderId: order.id,
            orderUuid: order.uuid,
            approvalState: order.approvalState,
            approvalReason: order.approvalReason,
            facts: {
                orderUuid: order.uuid,
                orderCode: order.code,
                currency: order.currencyCode,
                counterparty: counterparty
                    ? {
                          id: counterparty.erpId,
                          internalId: Number(counterparty.id),
                          name: counterparty.legalName || counterparty.shortName,
                      }
                    : null,
                initiatorErpId,
                lines: manual.map(l => ({
                    lineId: l.lineId,
                    productErpId: l.productErpId,
                    reference: l.reference,
                    effective: l.effective,
                })),
            },
        };
    }
}
