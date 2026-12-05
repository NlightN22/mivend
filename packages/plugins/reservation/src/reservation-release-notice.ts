import { Order, RequestContext, TransactionalConnection } from '@vendure/core';
import type { NotificationSender } from '@mivend/plugin-notification';

import { RESERVATION_NOTIFICATION_TYPES } from './notification-types';

// Sent on automatic releases only; the storefront shows its own ru/en text, reading the code from sourceId.
export async function notifyCustomerOfRelease(
    connection: TransactionalConnection,
    sender: NotificationSender,
    ctx: RequestContext,
    orderId: string,
): Promise<void> {
    const order = await connection.getRepository(ctx, Order).findOne({ where: { id: orderId } });
    if (!order?.customerId) return;
    await sender.send(ctx, {
        recipientType: 'customer',
        recipientId: String(order.customerId),
        kind: 'warning',
        sourceType: RESERVATION_NOTIFICATION_TYPES.customerReleased,
        sourceId: `${order.code}:${Date.now()}`,
        orderId: String(order.id),
        title: 'Reservation released',
        message: `The reservation of order ${order.code} has been released.`,
    });
}
