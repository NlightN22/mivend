import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { NotificationSender } from '@mivend/plugin-notification';
import { withSavepoint } from 'shared';
import { In } from 'typeorm';

import { Reservation } from './entities/reservation.entity';
import { RESERVATION_NOTIFICATION_TYPES } from './notification-types';
import { OrderManagerService } from './reminders/order-manager.service';
import { expirySourceId } from './reservation-expiry-source';
import { loggerCtx } from './types';

// A prepaid reserve is not expired at its end. A managed order is left to the manager reminders; without a manager
// staff are told once. Both are marked; a failed lookup or send leaves rows unmarked for the next sweep.
export async function flagPrepaidDue(
    connection: TransactionalConnection,
    sender: NotificationSender,
    managers: OrderManagerService,
    ctx: RequestContext,
    rows: Reservation[],
): Promise<number> {
    if (rows.length === 0) return 0;
    let managed: Set<string>;
    try {
        // The savepoint keeps a failed query from aborting the sweep transaction.
        managed = await withSavepoint(connection, ctx, () =>
            managers.ordersWithManager(ctx, [...new Set(rows.map(row => row.orderId))]),
        );
    } catch (error) {
        Logger.error(
            `Manager lookup for due prepaid reservations failed: ${(error as Error).message}`,
            loggerCtx,
        );
        return 0;
    }
    const handled: Reservation[] = [];
    for (const row of rows) {
        if (managed.has(row.orderId)) {
            handled.push(row);
            continue;
        }
        try {
            await withSavepoint(connection, ctx, () =>
                sender.send(ctx, {
                    recipientType: 'administrator-broadcast',
                    kind: 'error',
                    sourceType: RESERVATION_NOTIFICATION_TYPES.intervention,
                    sourceId: expirySourceId(row),
                    orderId: row.orderId,
                    title: 'Prepaid reservation needs manual intervention',
                    message: `Reservation ${String(row.id)} (order ${row.orderId}) expired at ${row.expiresAt.toISOString()} without release; the counterparty has no assigned manager.`,
                }),
            );
            handled.push(row);
        } catch (error) {
            Logger.error(
                `Reservation notification prepaid:${String(row.id)} failed: ${(error as Error).message}`,
                loggerCtx,
            );
        }
    }
    if (handled.length === 0) return 0;
    await connection
        .getRepository(ctx, Reservation)
        .update({ id: In(handled.map(row => row.id)) }, { interventionFlaggedAt: new Date() });
    for (const row of handled) {
        Logger.warn(
            `Prepaid reservation ${String(row.id)} (order ${row.orderId}) expired at ` +
                `${row.expiresAt.toISOString()} without release.`,
            loggerCtx,
        );
    }
    return handled.length;
}
