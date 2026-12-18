import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import {
    EventBus,
    HistoryService,
    Order,
    OrderService,
    Payment,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';
import type { HistoryEntryType } from '@vendure/common/lib/generated-types';
import { findBounded } from 'shared';

import { OrderCancellationPortRegistry } from './order-cancellation.port';
import { OrderChecksService } from './order-checks.service';
import { OrderRepricedEvent } from './order-repriced.event';

export const ORDER_REPRICED_HISTORY = 'ORDER_REPRICED';

export type RepriceHook = (ctx: RequestContext, orderId: string) => Promise<void>;

// Re-runs the order's discounts over what was just reserved (docs/pricing.md "Qualifying quantity").
@Injectable()
export class ShortReservationRepricer {
    private readonly hooks: RepriceHook[] = [];

    constructor(
        private connection: TransactionalConnection,
        private orders: OrderService,
        private history: HistoryService,
        private eventBus: EventBus,
        private submissions: OrderCancellationPortRegistry,
        private orderChecks: OrderChecksService,
    ) {}

    // Runs in the repricing transaction, so what a plugin derives from prices cannot be lost.
    onRepriced(hook: RepriceHook): void {
        this.hooks.push(hook);
    }

    // Caller holds the order lock in this transaction, the new reservation rows already saved.
    async reprice(ctx: RequestContext, orderId: ID): Promise<void> {
        const order = await this.orders.findOne(ctx, orderId, [
            'lines',
            'lines.productVariant',
            'shippingLines',
            'surcharges',
        ]);
        if (!order || (await this.isSettled(ctx, order))) return;
        const before = order.totalWithTax;
        // No updated lines: unit prices stay, only the order-dependent discounts are evaluated again.
        const repriced = await this.orders.applyPriceAdjustments(ctx, order, [], undefined, {
            recalculateShipping: false,
        });
        for (const hook of this.hooks) await hook(ctx, String(order.id));
        if (repriced.totalWithTax === before) return;
        // A dearer order is checked again as after a staff line edit (docs/checks-and-policies.md).
        if (repriced.totalWithTax > before)
            await this.orderChecks.run(ctx, String(order.id), 'on-edit');
        await this.history.createHistoryEntryForOrder(
            {
                ctx,
                orderId: order.id,
                type: ORDER_REPRICED_HISTORY as HistoryEntryType,
                data: {
                    reason: 'reservation-shortage',
                    previousTotalWithTax: before,
                    totalWithTax: repriced.totalWithTax,
                },
            } as never,
            true,
        );
        await this.eventBus.publish(
            new OrderRepricedEvent(
                ctx,
                String(order.id),
                order.code,
                before,
                repriced.totalWithTax,
            ),
        );
    }

    // Prices the ERP already has, or money already taken, are left as they are.
    private async isSettled(ctx: RequestContext, order: Order): Promise<boolean> {
        const fields = order.customFields as {
            isExternal?: boolean;
            erpOrderId?: string | null;
            erpPaidAmount?: number | null;
        };
        if (fields.isExternal || fields.erpOrderId || Number(fields.erpPaidAmount) > 0) return true;
        const submission = await this.submissions.get().submissionState(ctx, String(order.id));
        if (submission !== 'none') return true;
        const payments = await findBounded(this.connection.getRepository(ctx, Payment), {
            where: { order: { id: order.id } },
        });
        return payments.some(p => p.state === 'Settled');
    }
}
