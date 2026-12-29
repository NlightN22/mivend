import { Injectable } from '@nestjs/common';
import { ChecksService } from '@mivend/plugin-checks';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { OrderFloorFactsService } from '@mivend/plugin-price-entry';
import { OrderChecksService } from '@mivend/plugin-reservation';
import {
    Order,
    PaymentMetadata,
    PaymentMethodService,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';
import {
    AWAITING_MANAGER_KEY,
    ctxQueryBounded,
    CARD_AMOUNT_CHANGED_CODE,
    CREDIT_ACKNOWLEDGED_KEY,
    CREDIT_LIMIT_EXCEEDED_KEY,
    CREDIT_OVERDUE_KEY,
    DEFAULT_PREPAYMENT_RESERVE_DAYS,
    EXPECTED_AMOUNT_KEY,
    PAYMENT_FORM_BY_METHOD_CODE,
    PLACEMENT_KEY,
    hasFreightShippingLine,
    withAggregateLock,
    withSavepoint,
    type PaymentForm,
    type PlacementMetadata,
} from 'shared';

import {
    DeferredCreditAssessment,
    DeferredCreditAssessmentService,
} from './deferred-credit-assessment.service';
import {
    PLACEMENT_CHECK_STAGE,
    placementCaseCode,
    type CreditPlacementReason,
    type PlacementCaseKey,
} from './placement-cases';
import { PartnerCreditExposureService } from './partner-credit-exposure.service';
import { decidePlacement, payableAmountKopecks, type PlacementDecision } from './placement-policy';

export const CARD_AMOUNT_CHANGED_MESSAGE = `${CARD_AMOUNT_CHANGED_CODE}: the amount to pay changed, confirm it again`;

export interface PlacementResult {
    amount: number;
    amountChanged: boolean;
    decision: PlacementDecision;
    metadata: PaymentMetadata;
}

export interface PlacementPreview extends DeferredCreditAssessment {
    payableCardAmount: number;
    acknowledgementRequired: boolean;
    availableForms: PaymentForm[];
}

const NO_LIMIT: DeferredCreditAssessment = {
    exceeded: false,
    availableCredit: 0,
    orderAmount: 0,
    shippableAmount: 0,
    allowExceedingCreditLimit: false,
    prepaymentReserveDays: DEFAULT_PREPAYMENT_RESERVE_DAYS,
    limitControlled: false,
    hasPaymentTerm: false,
    excessKopecks: 0,
    overdue: false,
    overdueDays: 0,
    level: 'counterparty',
};

const PARTNER_RELINK_ATTEMPTS = 3;

// Applies the credit policy to every payment form at placement; the exposure read and the
// payment creation share one `credit-exposure:<counterparty>` lock (docs/concurrency.md).
@Injectable()
export class CreditPlacementService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterpartyService: CounterpartyService,
        private readonly assessmentService: DeferredCreditAssessmentService,
        private readonly paymentMethodService: PaymentMethodService,
        private readonly checks: ChecksService,
        private readonly orderChecks: OrderChecksService,
        private readonly floorFacts: OrderFloorFactsService,
        private readonly partnerCredit: PartnerCreditExposureService,
    ) {}

    async place(
        ctx: RequestContext,
        order: Order,
        form: PaymentForm,
        inputMetadata: PaymentMetadata = {},
    ): Promise<PlacementResult> {
        const customerId = order.customer?.id ?? order.customerId;
        const counterparty = customerId
            ? await this.counterpartyService.getForCustomer(ctx, customerId)
            : null;
        const evaluate = async (txCtx: RequestContext): Promise<PlacementResult> => {
            const assessment = (await this.assessmentService.assess(txCtx, order)) ?? NO_LIMIT;
            const credit = await this.creditHolds(txCtx, order, form, assessment);
            const creditDecides =
                (assessment.exceeded && credit.limitHold) ||
                (assessment.overdue && credit.overdueHold);
            const matrix = await this.matrixCase(txCtx, order, form, assessment, creditDecides);
            const confirmationHold = matrix?.hold === true;
            const floorApproval = form !== 'card' && (await this.needsFloorApproval(txCtx, order));
            const decision = decidePlacement({
                form,
                limitControlled: assessment.limitControlled,
                exceeded: assessment.exceeded,
                overdue: assessment.overdue,
                limitHold: credit.limitHold,
                overdueHold: credit.overdueHold,
                allowExceeding: assessment.allowExceedingCreditLimit,
                acknowledged: inputMetadata[CREDIT_ACKNOWLEDGED_KEY] === true,
                confirmationHold,
                floorApproval,
            });
            const reserveDays = decision.prepayment ? assessment.prepaymentReserveDays : null;
            const amount = payableAmountKopecks(form, order.totalWithTax, assessment.excessKopecks);
            const expected = inputMetadata[EXPECTED_AMOUNT_KEY];
            return {
                amount,
                amountChanged: typeof expected === 'number' && expected !== amount,
                decision,
                metadata: {
                    ...inputMetadata,
                    public: {
                        [CREDIT_LIMIT_EXCEEDED_KEY]: decision.creditLimitExceeded,
                        [CREDIT_OVERDUE_KEY]: decision.creditOverdue,
                        [AWAITING_MANAGER_KEY]: decision.route === 'manager-confirmation',
                    },
                    [PLACEMENT_KEY]: {
                        route: decision.route,
                        countsAgainstLimit: decision.countsAgainstLimit,
                        reserveDays,
                        ...(matrix && {
                            confirmationCase: matrix.code,
                            confirmationHold: matrix.hold,
                        }),
                    } satisfies PlacementMetadata,
                },
            };
        };
        if (!counterparty) return this.connection.withTransaction(ctx, evaluate);
        const underCounterpartyLock = (outer: RequestContext): Promise<PlacementResult> =>
            withAggregateLock(
                this.connection,
                outer,
                `credit-exposure:${counterparty.id}`,
                evaluate,
            );
        // The partner lock is always taken before the counterparty lock (docs/concurrency.md);
        // the link is re-read under it and the lock retried when the counterparty moved.
        for (let attempt = 0; attempt < PARTNER_RELINK_ATTEMPTS; attempt++) {
            const partner = await this.partnerCredit.limitFor(ctx, counterparty.id);
            if (!partner) return underCounterpartyLock(ctx);
            const result = await withAggregateLock(
                this.connection,
                ctx,
                `credit-exposure-partner:${partner.partnerId}`,
                async txCtx => {
                    const held = await this.partnerCredit.limitFor(txCtx, counterparty.id);
                    if (held?.partnerId !== partner.partnerId) return null;
                    return underCounterpartyLock(txCtx);
                },
            );
            if (result) return result;
        }
        throw new Error(
            `Counterparty ${counterparty.id} kept changing its partner during placement`,
        );
    }

    // The facts service is read-only and never exposes the floor or the price to the caller.
    private async needsFloorApproval(ctx: RequestContext, order: Order): Promise<boolean> {
        const facts = await this.floorFacts.forOrder(ctx, order.id);
        return facts.some(f => f.status !== 'ok');
    }

    // Layer 1: the credit cases' policy rows say whether an exceeded limit or an overdue debt holds the order.
    private async creditHolds(
        ctx: RequestContext,
        order: Order,
        form: PaymentForm,
        assessment: DeferredCreditAssessment,
    ): Promise<{ limitHold: boolean; overdueHold: boolean }> {
        const holds = { limitHold: true, overdueHold: true };
        if (form === 'card' || !assessment.limitControlled) return holds;
        const customerId = order.customer?.id ?? order.customerId;
        const branchId = customerId
            ? await this.assessmentService.resolveBranchId(ctx, order, customerId)
            : null;
        const holdsFor = async (reason: CreditPlacementReason): Promise<boolean> => {
            try {
                const result = await withSavepoint(this.connection, ctx, () =>
                    this.checks.evaluateWithInput(
                        ctx,
                        'order',
                        { branchId },
                        PLACEMENT_CHECK_STAGE,
                        {
                            reason,
                        },
                    ),
                );
                return result.strongestConsequence === 'hold';
            } catch (error) {
                this.orderChecks.recordFailure(String(order.id), PLACEMENT_CHECK_STAGE, error);
                return true;
            }
        };
        if (assessment.exceeded) holds.limitHold = await holdsFor('limit-exceeded');
        if (assessment.overdue) holds.overdueHold = await holdsFor('overdue');
        return holds;
    }

    // Layer 2: only when the credit rows do not already hold; the case's policy (hold) sends the order to a manager.
    private async matrixCase(
        ctx: RequestContext,
        order: Order,
        form: PaymentForm,
        assessment: DeferredCreditAssessment,
        creditDecides: boolean,
    ): Promise<{ code: string; hold: boolean } | null> {
        if (form === 'card' || creditDecides) return null;
        const methods = await ctxQueryBounded<{ code: string }>(
            this.connection,
            ctx,
            `SELECT sm.code FROM shipping_line sl
             INNER JOIN shipping_method sm ON sm.id = sl."shippingMethodId"
             WHERE sl."orderId" = $1`,
            [order.id],
        );
        const shippingLines = methods.map(m => ({ shippingMethod: { code: m.code } }));
        const key: PlacementCaseKey = {
            form,
            fulfillment: hasFreightShippingLine(shippingLines) ? 'delivery' : 'pickup',
            terms: assessment.hasPaymentTerm ? 'deferred' : 'no-terms',
        };
        const customerId = order.customer?.id ?? order.customerId;
        const branchId = customerId
            ? await this.assessmentService.resolveBranchId(ctx, order, customerId)
            : null;
        const code = placementCaseCode(key);
        try {
            const result = await withSavepoint(this.connection, ctx, () =>
                this.checks.evaluateWithInput(
                    ctx,
                    'order',
                    { branchId },
                    PLACEMENT_CHECK_STAGE,
                    key,
                ),
            );
            return { code, hold: result.strongestConsequence === 'hold' };
        } catch (error) {
            // A failing check never stops the order (#241); it waits for a manager instead of going straight to the ERP.
            this.orderChecks.recordFailure(String(order.id), PLACEMENT_CHECK_STAGE, error);
            return { code, hold: true };
        }
    }

    async preview(ctx: RequestContext, order: Order): Promise<PlacementPreview> {
        const assessment = (await this.assessmentService.assess(ctx, order)) ?? NO_LIMIT;
        const quotes = await this.paymentMethodService.getEligiblePaymentMethods(ctx, order);
        const forms = quotes
            .filter(q => q.isEligible)
            .map(q => PAYMENT_FORM_BY_METHOD_CODE[q.code])
            .filter((form): form is PaymentForm => Boolean(form));
        return {
            ...assessment,
            payableCardAmount:
                payableAmountKopecks('card', order.totalWithTax, assessment.excessKopecks) / 100,
            acknowledgementRequired: assessment.exceeded || assessment.overdue,
            availableForms: [...new Set(forms)],
        };
    }
}
