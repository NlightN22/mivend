import { Injectable, OnModuleInit } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { CheckRegistry } from '@mivend/plugin-checks';
import { ORDER_SUBJECT_TYPE } from '@mivend/plugin-reservation';
import type { OrderCheckSubject } from '@mivend/plugin-reservation';

import { OrderCreditGuardService } from './order-credit-guard.service';
import { OrderDiscountGuardService } from './order-discount-guard.service';
import { OrderFloorGuardService } from './order-floor-guard.service';
import { OrderPaymentGuardService } from './order-payment-guard.service';

export const ORDER_PRICE_APPROVAL = 'order.price-approval';
export const ORDER_DISCOUNT_APPROVAL = 'order.discount-approval';
export const ORDER_CREDIT_APPROVAL = 'order.credit-approval';
export const ORDER_PREPAYMENT_UNPAID = 'order.prepayment-unpaid';

interface SendCheck {
    code: string;
    description: string;
    hard: boolean;
    holds: (ctx: RequestContext, orderId: string) => Promise<boolean>;
}

// Rule text: docs/external-approvals.md "ERP send checks". Floor and credit are hard: only the approval releases them.
@Injectable()
export class OrderSendChecksRegistrar implements OnModuleInit {
    constructor(
        private registry: CheckRegistry,
        private floor: OrderFloorGuardService,
        private discount: OrderDiscountGuardService,
        private credit: OrderCreditGuardService,
        private payment: OrderPaymentGuardService,
    ) {}

    onModuleInit(): void {
        const checks: SendCheck[] = [
            {
                code: ORDER_PRICE_APPROVAL,
                description: 'A price below or without the floor price waits for an approval.',
                hard: true,
                holds: (ctx, id) => this.floor.blocksSend(ctx, id),
            },
            {
                code: ORDER_DISCOUNT_APPROVAL,
                description: 'A manual discount waits for an approval.',
                hard: false,
                holds: (ctx, id) => this.discount.blocksSend(ctx, id),
            },
            {
                code: ORDER_CREDIT_APPROVAL,
                description: 'A credit limit excess or overdue debt waits for an approval.',
                hard: true,
                holds: (ctx, id) => this.credit.blocksSend(ctx, id),
            },
            {
                code: ORDER_PREPAYMENT_UNPAID,
                description: 'A prepayment order is neither paid in full nor approved.',
                hard: false,
                holds: (ctx, id) => this.payment.blocksSend(ctx, id),
            },
        ];
        for (const check of checks) {
            this.registry.registerCheck<OrderCheckSubject>({
                code: check.code,
                subjectType: ORDER_SUBJECT_TYPE,
                stages: ['pre-send-to-erp'],
                description: check.description,
                defaultConsequence: 'hold',
                hard: check.hard,
                sendOnly: true,
                evaluate: async (subject, { ctx }) =>
                    (await check.holds(ctx, subject.orderId))
                        ? [{ severity: 'warning', facts: {}, messageKey: `${check.code}.waiting` }]
                        : [],
            });
        }
    }
}
