import { Order, RequestContext, TransactionalConnection } from '@vendure/core';
import type { NotificationSender } from '@mivend/plugin-notification';

import { RESERVATION_NOTIFICATION_TYPES } from './notification-types';
import type { OrderManagerService } from './reminders/order-manager.service';
import { REASON_LABEL } from './reservation-failure';
import type { ReservationFailure } from './reservation-failure';

// The order's manager is told; an order without one goes to every staff member who can see it. A repeat of the same reason on the same order is one notification.
export async function notifyReservationRefused(
    connection: TransactionalConnection,
    sender: NotificationSender,
    managers: OrderManagerService,
    ctx: RequestContext,
    orderId: string,
    failure: ReservationFailure,
): Promise<void> {
    const order = await connection.getRepository(ctx, Order).findOne({ where: { id: orderId } });
    if (!order) return;
    const manager = await managers.managerOf(ctx, orderId);
    await sender.send(ctx, {
        recipientType: manager ? 'administrator' : 'administrator-broadcast',
        recipientId: manager,
        kind: 'error',
        sourceType: RESERVATION_NOTIFICATION_TYPES.reserveRefused,
        sourceId: `${order.code}:${failure.reason}:${failure.detail}`.slice(0, 250),
        orderId,
        title: 'The order could not be reserved',
        message: `Order ${order.code}: ${REASON_LABEL[failure.reason]}. ${failure.detail}`,
    });
}
