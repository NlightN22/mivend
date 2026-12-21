import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Ctx, Order, Payment, RequestContext, TransactionalConnection } from '@vendure/core';

import { OrderStatusReferenceService } from '@mivend/plugin-erp-order';
import { findBounded } from 'shared';

import { erpStageFacts, isOrderCancellable } from './order-cancellation.decision';
import { ReservationSettings } from './reservation-settings';

@Resolver('Order')
export class OrderCancellableResolver {
    constructor(
        private connection: TransactionalConnection,
        private statuses: OrderStatusReferenceService,
        private settings: ReservationSettings,
    ) {}

    @ResolveField()
    confirmationExpiryDays(): number {
        return this.settings.defaultReservationDays();
    }

    @ResolveField()
    async cancellable(@Ctx() ctx: RequestContext, @Parent() order: Order): Promise<boolean> {
        if (order.customFields.isExternal) return false;
        const payments = await findBounded(this.connection.getRepository(ctx, Payment), {
            where: { order: { id: order.id } },
        });
        const fields = order.customFields;
        const dictionary = await this.statuses.dictionary(ctx);
        return isOrderCancellable({
            orderState: order.state,
            erpStatus: erpStageFacts(dictionary, fields.erpStatus),
            erpOrderId: fields.erpOrderId ?? null,
            latestFulfillmentState: fields.latestFulfillmentState ?? null,
            hasSettledPayment: payments.some(p => p.state === 'Settled'),
            cancelRequestStatus: fields.cancelRequestStatus ?? null,
            submission: 'none',
            requestRegistered: true,
        });
    }
}
