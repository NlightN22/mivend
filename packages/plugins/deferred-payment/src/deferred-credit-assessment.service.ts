import { Injectable } from '@nestjs/common';
import { BranchSettingsService } from '@mivend/plugin-access-control';
import { CheckPolicyService } from '@mivend/plugin-checks';
import {
    CounterpartyService,
    CreditLimitCheckService,
    TradingPointService,
} from '@mivend/plugin-counterparty';
import { ID, Order, RequestContext } from '@vendure/core';
import { DEFAULT_PREPAYMENT_RESERVE_DAYS, isLimitControlled } from 'shared';

import { CREDIT_LIMIT_CHECK_CODE } from './credit-limit.check';
import { OpenDeferredExposureService } from './open-deferred-exposure.service';
import { PartnerCreditExposureService } from './partner-credit-exposure.service';
import { OrderShippableAmountService } from './order-shippable-amount.service';
import { OverdueDaysAdapter } from './overdue-days.adapter';

export interface DeferredCreditAssessment {
    exceeded: boolean;
    availableCredit: number;
    orderAmount: number;
    // What can ship now (warehouse stock only), in rubles; the limit is judged on it, not on orderAmount.
    shippableAmount: number;
    allowExceedingCreditLimit: boolean;
    prepaymentReserveDays: number;
    limitControlled: boolean;
    // The buyer has a payment term (the counterparty's payment delay), whatever the limit.
    hasPaymentTerm: boolean;
    // Debt above the limit that exists before this order, in kopecks.
    excessKopecks: number;
    // The term control: the oldest unpaid document is overdue by at least one day (limit-controlled buyers, credit.limit policy on).
    overdue: boolean;
    overdueDays: number;
    // Which limit decided: the partner's sum, or the counterparty pool (ADR-008, #542).
    level: 'partner' | 'counterparty';
    partnerLimitRubles?: number;
    partnerUsedRubles?: number;
}

// Single source of the over-limit decision, shared by the placement policy and the checkout preview.
@Injectable()
export class DeferredCreditAssessmentService {
    constructor(
        private readonly counterpartyService: CounterpartyService,
        private readonly creditLimitCheckService: CreditLimitCheckService,
        private readonly exposureService: OpenDeferredExposureService,
        private readonly branchSettingsService: BranchSettingsService,
        private readonly tradingPointService: TradingPointService,
        private readonly checkPolicies: CheckPolicyService,
        private readonly shippable: OrderShippableAmountService,
        private readonly overdueDays: OverdueDaysAdapter,
        private readonly partnerCredit: PartnerCreditExposureService,
    ) {}

    // The order's own branch once placed; before placement, the preferred trading point's servicing branch.
    async resolveBranchId(
        ctx: RequestContext,
        order: Order,
        customerId: ID,
    ): Promise<string | null> {
        const own = (order.customFields as { branchId?: string | null } | undefined)?.branchId;
        if (own) return own;
        const point = await this.tradingPointService.getPreferredForCustomer(ctx, customerId);
        return point ? await this.tradingPointService.resolveServicingBranchId(ctx, point) : null;
    }

    async assess(ctx: RequestContext, order: Order): Promise<DeferredCreditAssessment | null> {
        const customerId: ID | undefined = order.customer?.id ?? order.customerId;
        const counterparty = customerId
            ? await this.counterpartyService.getForCustomer(ctx, customerId)
            : null;
        if (!counterparty || !customerId) return null;
        const open = await this.exposureService.sumUnconfirmedRubles(
            ctx,
            counterparty.id,
            order.id,
        );
        const orderRubles = order.totalWithTax / 100;
        const branchId = await this.resolveBranchId(ctx, order, customerId);
        const shippableRubles = Math.min(
            orderRubles,
            (await this.shippable.forOrder(ctx, order, branchId)) / 100,
        );
        const partner = await this.partnerCredit.limitFor(ctx, counterparty.id);
        const level = partner;
        // An empty or zero partner limit means no credit at all; the term (payment delay) stays on the counterparty.
        const limitControlled = level
            ? level.limitRubles > 0 && Number(counterparty.paymentDelayDays) > 0
            : isLimitControlled(counterparty);
        const partnerUsed = level
            ? await this.partnerCredit.usedFor(ctx, level.partnerId, order.id)
            : 0;
        const decision = level
            ? {
                  withinLimit:
                      Math.round((partnerUsed + shippableRubles) * 100) <=
                      Math.round(level.limitRubles * 100),
              }
            : this.creditLimitCheckService.decide(counterparty, null, open + shippableRubles);
        const settings = await this.branchSettingsService.resolveEffective(ctx, branchId);
        // The `checkout` policy of `credit.limit`: off = no limit control, hold = manager confirmation,
        // info/warn = the order may go to the ERP now once the customer acknowledges.
        const policy = await this.checkPolicies.resolve(
            ctx,
            CREDIT_LIMIT_CHECK_CODE,
            'checkout',
            branchId,
        );
        const available = level
            ? level.limitRubles - partnerUsed
            : Number(counterparty.creditLimit) - Number(counterparty.creditBalance) - open;
        const overdueDays =
            policy.enabled && limitControlled
                ? await this.overdueDays.daysFor(ctx, String(counterparty.id))
                : 0;
        return {
            exceeded: policy.enabled && limitControlled && !decision.withinLimit,
            availableCredit: Math.round(available),
            orderAmount: Math.round(orderRubles),
            shippableAmount: Math.round(shippableRubles),
            allowExceedingCreditLimit: policy.enabled && policy.consequence !== 'hold',
            prepaymentReserveDays:
                settings?.prepaymentReserveDays ?? DEFAULT_PREPAYMENT_RESERVE_DAYS,
            limitControlled,
            hasPaymentTerm: Number(counterparty.paymentDelayDays) > 0,
            excessKopecks: limitControlled ? Math.max(0, Math.round(-available * 100)) : 0,
            overdue: overdueDays >= 1,
            overdueDays,
            level: level ? 'partner' : 'counterparty',
            ...(level && {
                partnerLimitRubles: level.limitRubles,
                partnerUsedRubles: partnerUsed,
            }),
        };
    }
}
