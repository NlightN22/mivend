import { Injectable } from '@nestjs/common';
import { DeferredCreditAssessmentService } from '@mivend/plugin-deferred-payment';
import { Order, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

// Read-only: a prepayment customer's order (no credit limit or no payment delay) leaves for the ERP only once paid in full.
@Injectable()
export class OrderPaymentGuardService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly assessment: DeferredCreditAssessmentService,
    ) {}

    async blocksSend(ctx: RequestContext, orderId: number | string): Promise<boolean> {
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: orderId } });
        if (!order) return false;
        const terms = await this.assessment.assess(ctx, order);
        // No counterparty: the builder skips such an order right after the guards (no Counterparty / no customer).
        if (!terms || terms.limitControlled) return false;
        const [row] = await ctxQuery<Array<{ settled: string }>>(
            this.connection,
            ctx,
            `SELECT COALESCE(SUM(amount), 0) AS settled FROM payment
              WHERE "orderId" = $1 AND state = 'Settled'`,
            [orderId],
        );
        return Number(row?.settled ?? 0) < order.totalWithTax;
    }
}
