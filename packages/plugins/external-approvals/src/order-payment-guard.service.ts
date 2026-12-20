import { Injectable } from '@nestjs/common';
import { DeferredCreditAssessmentService } from '@mivend/plugin-deferred-payment';
import { Order, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

import { BODY_AMOUNT_IS_CURRENT_SQL } from './request-amount.sql';
import { CREDIT_APPROVAL_TYPE } from './types';

// Read-only: a prepayment customer's order (no credit limit or no payment delay) leaves for the ERP only once paid in full or approved for its current total.
@Injectable()
export class OrderPaymentGuardService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly assessment: DeferredCreditAssessmentService,
    ) {}

    async isPrepaid(ctx: RequestContext, orderId: number | string): Promise<boolean> {
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: orderId } });
        return order ? this.settledCoversTotal(ctx, order) : false;
    }

    // What a paid order that is held for payment still lacks, shown to the client and staff (#514).
    async unpaidDifference(ctx: RequestContext, orderId: number | string): Promise<number | null> {
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: orderId } });
        const fields = order?.customFields as
            | { isExternal?: boolean; erpOrderId?: string | null }
            | undefined;
        if (!order || order.active || order.state === 'Cancelled') return null;
        if (fields?.isExternal || fields?.erpOrderId) return null;
        const settled = await this.settledTotal(ctx, order);
        if (settled <= 0 || settled >= order.totalWithTax) return null;
        return (await this.blocksSend(ctx, orderId)) ? order.totalWithTax - settled : null;
    }

    private async settledTotal(ctx: RequestContext, order: Order): Promise<number> {
        const [row] = await ctxQuery<Array<{ settled: string }>>(
            this.connection,
            ctx,
            `SELECT COALESCE(SUM(amount), 0) AS settled FROM payment
              WHERE "orderId" = $1 AND state = 'Settled'`,
            [order.id],
        );
        return Number(row?.settled ?? 0);
    }

    private async settledCoversTotal(ctx: RequestContext, order: Order): Promise<boolean> {
        return (await this.settledTotal(ctx, order)) >= order.totalWithTax;
    }

    async blocksSend(ctx: RequestContext, orderId: number | string): Promise<boolean> {
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: orderId } });
        if (!order) return false;
        const terms = await this.assessment.assess(ctx, order);
        // No counterparty: the builder skips such an order right after the guards (no Counterparty / no customer).
        if (!terms || terms.limitControlled) return false;
        if (await this.settledCoversTotal(ctx, order)) return false;
        const [latest] = await ctxQuery<
            Array<{
                outcome: string | null;
                status: string;
                withdrawn: boolean;
                reason: string | null;
                current: boolean;
            }>
        >(
            this.connection,
            ctx,
            `SELECT outcome, status, ("cancelKey" IS NOT NULL) AS withdrawn,
                    "requestBody" -> 'credit' ->> 'reason' AS reason,
                    ${BODY_AMOUNT_IS_CURRENT_SQL} AS current FROM external_approval_request
              WHERE "orderId" = $1 AND "approvalType" = $2 ORDER BY version DESC LIMIT 1`,
            [orderId, CREDIT_APPROVAL_TYPE],
        );
        const approved =
            latest?.withdrawn === false &&
            (latest.outcome === 'approved' || latest.status === 'not-required') &&
            latest.reason === 'prepayment' &&
            latest.current;
        return !approved;
    }
}
