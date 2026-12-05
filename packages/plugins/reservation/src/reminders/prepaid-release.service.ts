import { Injectable, Logger } from '@nestjs/common';
import { Order, RequestContext, TransactionalConnection } from '@vendure/core';
import { OrderStatusReferenceService } from '@mivend/plugin-erp-order';
import { NotificationSender } from '@mivend/plugin-notification';
import { getManyBounded, withOrderCancelLocks } from 'shared';

import { Reservation } from '../entities/reservation.entity';
import { erpStageFacts, isReserveLeftToErp } from '../order-cancellation.decision';
import { notifyCustomerOfRelease } from '../reservation-release-notice';
import { ReservationSettings } from '../reservation-settings';
import { ReservationTermReleaseService } from '../term/reservation-term-release.service';
import { loggerCtx } from '../types';
import { OrderManagerService } from './order-manager.service';
import { ReservationReminderLedger } from './reservation-reminder.ledger';

const BATCH = 200;
const DAY_MS = 86_400_000;
export const PREPAID_RELEASE_REASON = 'The prepaid reservation was released after its end';

// The prepaid safety valve: long past its end only the reserve is released, the order and the money stay.
@Injectable()
export class PrepaidReleaseService {
    constructor(
        private connection: TransactionalConnection,
        private statuses: OrderStatusReferenceService,
        private termRelease: ReservationTermReleaseService,
        private managers: OrderManagerService,
        private ledger: ReservationReminderLedger,
        private sender: NotificationSender,
        private settings: ReservationSettings,
    ) {}

    async releaseDue(ctx: RequestContext, now = new Date()): Promise<number> {
        const cutoff = new Date(
            now.getTime() - this.settings.prepaidReleaseAfterEndDays() * DAY_MS,
        );
        let released = 0;
        let firstError: unknown;
        let afterId: string | null = null;
        for (;;) {
            const batch = await this.dueOrderIds(ctx, cutoff, afterId);
            for (const orderId of batch) {
                try {
                    if (await this.releaseOrder(ctx, orderId, cutoff)) released += 1;
                } catch (error) {
                    Logger.error(
                        `Prepaid release of order ${orderId} failed: ${String(error)}`,
                        loggerCtx,
                    );
                    firstError ??= error;
                }
            }
            if (batch.length < BATCH) break;
            afterId = batch[batch.length - 1]!;
        }
        if (firstError !== undefined) throw firstError;
        return released;
    }

    // Keyset by order: orders left to the ERP stay due and are never re-read within one sweep.
    private async dueOrderIds(
        ctx: RequestContext,
        cutoff: Date,
        afterId: string | null,
    ): Promise<string[]> {
        const query = this.connection
            .getRepository(ctx, Reservation)
            .createQueryBuilder('reservation')
            .select('reservation.orderId', 'orderId')
            .distinct(true)
            .where('reservation.status = :status', { status: 'active' })
            .andWhere('reservation.creationMethod = :method', { method: 'auto-prepaid' })
            .andWhere('reservation.expiresAt <= :cutoff', { cutoff });
        if (afterId !== null) query.andWhere('reservation.orderId > :afterId', { afterId });
        const rows = await query
            .orderBy('reservation.orderId', 'ASC')
            .limit(BATCH)
            .getRawMany<{ orderId: string }>();
        return rows.map(row => row.orderId);
    }

    private releaseOrder(ctx: RequestContext, orderId: string, cutoff: Date): Promise<boolean> {
        return withOrderCancelLocks(this.connection, ctx, orderId, async txCtx => {
            const order = await this.connection
                .getRepository(txCtx, Order)
                .findOne({ where: { id: orderId } });
            if (!order || (await this.isLeftToErp(txCtx, order))) return false;
            // Re-read under the locks: an extension or a release may have landed since the sweep read.
            const active = await getManyBounded(
                this.connection
                    .getRepository(txCtx, Reservation)
                    .createQueryBuilder('reservation')
                    .setLock('pessimistic_write')
                    .where('reservation.orderId = :orderId', { orderId })
                    .andWhere('reservation.status = :status', { status: 'active' }),
            );
            if (
                !active.some(row => row.creationMethod === 'auto-prepaid') ||
                active.some(row => row.expiresAt > cutoff)
            ) {
                return false;
            }
            await this.termRelease.release(txCtx, orderId, PREPAID_RELEASE_REASON);
            await this.tellManager(txCtx, order, active);
            await notifyCustomerOfRelease(this.connection, this.sender, txCtx, orderId);
            return true;
        });
    }

    private async isLeftToErp(ctx: RequestContext, order: Order): Promise<boolean> {
        const fields = order.customFields;
        if (fields.isExternal) return true;
        const dictionary = await this.statuses.dictionary(ctx);
        return isReserveLeftToErp({
            orderState: order.state,
            erpStatus: erpStageFacts(dictionary, fields.erpStatus),
            erpOrderId: fields.erpOrderId ?? null,
            latestFulfillmentState: fields.latestFulfillmentState ?? null,
        });
    }

    private async tellManager(
        ctx: RequestContext,
        order: Order,
        rows: Reservation[],
    ): Promise<void> {
        const manager = await this.managers.managerOf(ctx, String(order.id));
        if (!manager) {
            Logger.warn(
                `Prepaid reserve of order ${order.code} was released; the order has no manager to tell`,
                loggerCtx,
            );
            return;
        }
        for (const row of rows) {
            await this.ledger.add(ctx, {
                reservationId: String(row.id),
                orderCode: order.code,
                kind: 'prepaid-released',
                endsAt: row.expiresAt,
                recipientAdministratorId: manager,
            });
        }
    }
}
