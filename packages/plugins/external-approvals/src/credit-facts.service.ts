import { Injectable, Logger } from '@nestjs/common';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import {
    DeferredCreditAssessmentService,
    OpenDeferredExposureService,
    OverdueDaysAdapter,
} from '@mivend/plugin-deferred-payment';
import { Order, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { CREDIT_LIMIT_EXCEEDED_KEY, CREDIT_OVERDUE_KEY, PLACEMENT_KEY, ctxQuery } from 'shared';
import type { ApprovalReasonCode } from 'shared';

import type { ApprovalState } from './approval-state';
import { creditSection } from './credit-request-body';
import { deriveCreditTriggers } from './credit-triggers';
import { loggerCtx } from './types';
import type { CreditFacts, CreditRequestReason } from './types';

export const LATEST_PLACEMENT_SQL = `(SELECT p.metadata::jsonb FROM payment p
    WHERE p."orderId" = o.id AND p.state NOT IN ('Cancelled', 'Declined', 'Error')
      AND p.metadata::jsonb ? '${PLACEMENT_KEY}'
    ORDER BY p."createdAt" DESC, p.id DESC LIMIT 1)`;

const heldBy = (key: string): string =>
    `((${LATEST_PLACEMENT_SQL} -> 'public' ->> '${key}') = 'true'
    AND (${LATEST_PLACEMENT_SQL} -> '${PLACEMENT_KEY}' ->> 'route') = 'manager-confirmation')`;

export const EXCESS_PLACEMENT_SQL = heldBy(CREDIT_LIMIT_EXCEEDED_KEY);
// Placed on the manager route by the amount control (excess) or the term control (overdue).
export const OVER_LIMIT_PLACEMENT_SQL = `(${EXCESS_PLACEMENT_SQL} OR ${heldBy(CREDIT_OVERDUE_KEY)})`;

// Every order OVER_LIMIT_PLACEMENT_SQL can match; the text must stay that of IDX_payment_held_placement.
export const HELD_PAYMENT_ORDERS_SQL = `SELECT p."orderId" FROM payment p
    WHERE (p.metadata::jsonb -> '${PLACEMENT_KEY}' ->> 'route') = 'manager-confirmation'
      AND ((p.metadata::jsonb -> 'public' ->> '${CREDIT_LIMIT_EXCEEDED_KEY}') = 'true'
        OR (p.metadata::jsonb -> 'public' ->> '${CREDIT_OVERDUE_KEY}') = 'true')`;

export const UNPAID_SQL = `COALESCE((SELECT SUM(pay.amount) FROM payment pay
    WHERE pay."orderId" = o.id AND pay.state = 'Settled'), 0) < (o."subTotalWithTax" + o."shippingWithTax")`;

export type CreditFactsResult =
    | {
          required: false;
          reason: string;
          managerDecision?: {
              orderId: number;
              approvalState: ApprovalState;
              code: ApprovalReasonCode;
          };
      }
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
    excessPlaced: boolean;
    route: string | null;
    unpaid: boolean;
}

@Injectable()
export class CreditFactsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterparties: CounterpartyService,
        private readonly exposure: OpenDeferredExposureService,
        private readonly overdue: OverdueDaysAdapter,
        private readonly assessment: DeferredCreditAssessmentService,
    ) {}

    // The stored placement flag is a snapshot: exposure and the order may have changed since. A card pays its excess.
    private async liveTerms(
        ctx: RequestContext,
        row: OrderRow,
    ): Promise<Awaited<ReturnType<DeferredCreditAssessmentService['assess']>>> {
        if (row.route === 'after-payment') return null;
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: row.id } });
        return order ? await this.assessment.assess(ctx, order) : null;
    }

    // Only the staff action asks for the prepayment request (explicitPrepayment); placement and the sweep never do.
    async load(
        ctx: RequestContext,
        orderId: number | string,
        explicitPrepayment = false,
    ): Promise<CreditFactsResult> {
        const [order] = await ctxQuery<OrderRow[]>(
            this.connection,
            ctx,
            `SELECT o.id, o.code, o.state, o."currencyCode", o."customerId",
                    (o."subTotalWithTax" + o."shippingWithTax") AS total,
                    o."customFieldsUuid" AS uuid, o."customFieldsApprovalstate" AS "approvalState",
                    COALESCE(${OVER_LIMIT_PLACEMENT_SQL}, false) AS "overLimit",
                    COALESCE(${EXCESS_PLACEMENT_SQL}, false) AS "excessPlaced",
                    (${LATEST_PLACEMENT_SQL} -> '${PLACEMENT_KEY}' ->> 'route') AS route,
                    (${UNPAID_SQL}) AS unpaid
               FROM "order" o WHERE o.id = $1`,
            [orderId],
        );
        if (!order || order.state === 'Cancelled') {
            return { required: false, reason: 'not an over-limit placement' };
        }
        let reason: CreditRequestReason | undefined;
        if (order.overLimit && order.approvalState !== 'NEEDS_MANAGER_DECISION') {
            const live = await this.liveTerms(ctx, order);
            if (live?.limitControlled && !live.exceeded && !live.overdue) {
                return {
                    required: false,
                    reason: 'cause removed: within the limit, nothing overdue',
                };
            }
        }
        if (!order.overLimit) {
            const terms = await this.liveTerms(ctx, order);
            if (explicitPrepayment && terms && !terms.limitControlled && order.unpaid)
                reason = 'prepayment';
            else if (!(terms?.limitControlled && (terms.exceeded || terms.overdue))) {
                return { required: false, reason: 'not an over-limit placement' };
            }
        }
        const counterparty = order.customerId
            ? await this.counterparties.getForCustomer(ctx, order.customerId)
            : null;
        const live = reason ? null : await this.liveTerms(ctx, order);
        const partnerTerms = live?.level === 'partner' ? live : null;
        if (!reason && counterparty && !partnerTerms && !(Number(counterparty.creditLimit) > 0)) {
            return { required: false, reason: 'no credit limit (prepayment)' };
        }
        if (!order.uuid || !counterparty?.managerErpId) {
            Logger.warn(
                `Order ${order.code} is over the limit but no approval can be requested (no customer, counterparty or assigned manager): held`,
                loggerCtx,
            );
            return {
                required: false,
                reason: 'over the limit without a manager: held',
                managerDecision: {
                    orderId: order.id,
                    approvalState: order.approvalState,
                    code: 'CREDIT_NO_MANAGER',
                },
            };
        }
        const open = await this.exposure.sumUnconfirmedRubles(ctx, counterparty.id, order.id);
        const picture = reason
            ? null
            : await this.overdue.pictureFor(ctx, String(counterparty.id), order.currencyCode);
        const facts: CreditFacts = {
            orderUuid: order.uuid,
            orderCode: order.code,
            currency: order.currencyCode,
            orderTotalKopecks: Number(order.total),
            counterpartyId: Number(counterparty.id),
            counterpartyErpId: counterparty.erpId,
            counterpartyName: counterparty.legalName || counterparty.shortName,
            managerErpId: counterparty.managerErpId,
            creditLimitRubles: reason
                ? 0
                : (partnerTerms?.partnerLimitRubles ?? Number(counterparty.creditLimit)),
            creditBalanceRubles: partnerTerms
                ? (partnerTerms.partnerUsedRubles ?? 0)
                : Number(counterparty.creditBalance),
            openUnconfirmedRubles: partnerTerms ? 0 : open,
            overdueDays:
                picture?.days ?? (await this.overdue.daysFor(ctx, String(counterparty.id))),
            ...(picture?.amountKopecks && { overdueAmountKopecks: picture.amountKopecks }),
            ...(picture?.documents && { overdueDocuments: picture.documents }),
            ...(reason && { reason }),
        };
        // A term-only placement whose debt has since been paid has nothing left to approve.
        if (
            !reason &&
            !order.excessPlaced &&
            deriveCreditTriggers(creditSection(facts)).length === 0
        ) {
            return { required: false, reason: 'neither overdue nor over the limit' };
        }
        return { required: true, orderId: order.id, approvalState: order.approvalState, facts };
    }
}
