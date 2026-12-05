import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import {
    EventBus,
    Order,
    OrderService,
    Payment,
    PaymentService,
    RequestContext,
    TransactionalConnection,
    isGraphQlErrorResult,
} from '@vendure/core';
import { ErpOrderStatusEvent, OrderStatusReferenceService } from '@mivend/plugin-erp-order';
import { NotificationSender } from '@mivend/plugin-notification';

import { RESERVATION_NOTIFICATION_TYPES } from './notification-types';
import { findBounded, withOrderCancelLocks } from 'shared';

import { Reservation } from './entities/reservation.entity';
import { decideCancellation, erpStageFacts } from './order-cancellation.decision';
import type { CancelDecision, CancelRefusal } from './order-cancellation.decision';
import { OrderCancellationPortRegistry } from './order-cancellation.port';
import { OrderNotEligibleError } from './reservation-errors';
import { notifyCustomerOfRelease } from './reservation-release-notice';
import { ReservationService } from './reservation.service';
import { NOT_HELD_BY_PENDING_EXTENSION } from './term/pending-extension';

export type CancelReason =
    | 'reserve-expired'
    | 'point-confirmation-expired'
    | 'held-order-expired'
    | 'customer-request'
    | 'staff-request';

const AUTOMATIC_REASONS: readonly string[] = [
    'reserve-expired',
    'point-confirmation-expired',
    'held-order-expired',
];

export type CancelOutcome =
    | { kind: 'cancelled'; eventSent: boolean }
    | { kind: 'cancel-requested' }
    | { kind: 'already-cancelled' }
    | { kind: 'already-requested' }
    | { kind: 'left-to-erp' }
    | { kind: 'reserve-not-due' }
    | { kind: 'not-cancellable'; reason: CancelRefusal };

export interface CancelOptions {
    // false at the reserve deadline: a registered order is left to the ERP's own release job.
    requestRegistered?: boolean;
    // Reserve deadline sweep: skip when no active reservation is due by then (extended or released since the sweep read it).
    reserveDueBy?: Date;
    // With reserveDueBy: rows ended after this wait for their open extension request.
    extensionHeldAfter?: Date;
    // Re-checked under the order locks; false returns 'reserve-not-due' (the caller's own deadline moved or passed).
    stillDue?: (ctx: RequestContext, order: Order) => Promise<boolean>;
}

// Every cancel path goes through here (docs/order-contracts.md, "Reserve and order cancellation"),
// under the cancel locks so a cancel, a confirm and a registration result serialize per order.
@Injectable()
export class OrderCancellationService {
    constructor(
        private connection: TransactionalConnection,
        private orderService: OrderService,
        private paymentService: PaymentService,
        private reservationService: ReservationService,
        private notificationSender: NotificationSender,
        private eventBus: EventBus,
        private portRegistry: OrderCancellationPortRegistry,
        private statuses: OrderStatusReferenceService,
    ) {}

    async cancel(
        ctx: RequestContext,
        orderId: ID,
        reason: CancelReason,
        options: CancelOptions = {},
    ): Promise<CancelOutcome> {
        return withOrderCancelLocks(this.connection, ctx, orderId, async txCtx => {
            const order = await this.connection
                .getRepository(txCtx, Order)
                .findOne({ where: { id: orderId } });
            if (!order) throw new OrderNotEligibleError('Order not found');
            if (order.customFields.isExternal) {
                throw new OrderNotEligibleError('Orders from the ERP are managed there');
            }

            if (options.reserveDueBy && !(await this.hasReserveDueBy(txCtx, orderId, options))) {
                return { kind: 'reserve-not-due' };
            }

            if (options.stillDue && !(await options.stillDue(txCtx, order))) {
                return { kind: 'reserve-not-due' };
            }

            const decision = await this.decide(txCtx, order, options.requestRegistered ?? true);
            return this.perform(txCtx, order, reason, decision);
        });
    }

    // Local cancel: release reservations, void the authorized payment, Vendure Cancelled, history
    // reason, staff notification. Callers hold withOrderCancelLocks.
    async cancelLocally(ctx: RequestContext, order: Order, reason: string): Promise<void> {
        const released = await this.reservationService.releaseReservations(ctx, order.id);
        if (released > 0 && AUTOMATIC_REASONS.includes(reason)) {
            await notifyCustomerOfRelease(
                this.connection,
                this.notificationSender,
                ctx,
                String(order.id),
            );
        }

        const payments = await findBounded(this.connection.getRepository(ctx, Payment), {
            where: { order: { id: order.id } },
        });
        for (const payment of payments.filter(p => p.state === 'Authorized')) {
            await this.paymentService.cancelPayment(ctx, payment.id);
        }

        const result = await this.orderService.cancelOrder(ctx, {
            orderId: order.id,
            reason,
            cancelShipping: true,
        });
        if (isGraphQlErrorResult(result)) {
            throw new Error(`Order ${order.code} could not be cancelled: ${result.message}`);
        }

        await this.connection
            .getRepository(ctx, Order)
            .update(order.id, { customFields: { cancelReason: reason } });
        const cancelledStatus = (await this.statuses.dictionary(ctx)).codeWith('cancelled');
        this.eventBus.publish(new ErpOrderStatusEvent(ctx, order.code, cancelledStatus));
        await this.notify(ctx, order, 'info', 'Order cancelled', `Order ${order.code}: ${reason}.`);
        if (payments.some(p => p.state === 'Settled')) {
            await this.notify(
                ctx,
                order,
                'error',
                'Cancelled order has a settled payment',
                `Order ${order.code} was cancelled and needs a manual refund.`,
            );
        }
    }

    async notify(
        ctx: RequestContext,
        order: Order,
        kind: 'info' | 'error',
        title: string,
        message: string,
    ): Promise<void> {
        await this.notificationSender.send(ctx, {
            recipientType: 'administrator-broadcast',
            kind,
            sourceType: RESERVATION_NOTIFICATION_TYPES.orderCancellation,
            sourceId: `${order.code}:${title}`,
            title,
            message,
        });
    }

    private hasReserveDueBy(
        ctx: RequestContext,
        orderId: ID,
        { reserveDueBy, extensionHeldAfter }: CancelOptions,
    ): Promise<boolean> {
        const query = this.connection
            .getRepository(ctx, Reservation)
            .createQueryBuilder('reservation')
            .where('reservation.orderId = :orderId', { orderId: String(orderId) })
            .andWhere('reservation.status = :status', { status: 'active' })
            .andWhere('reservation.expiresAt <= :reserveDueBy', { reserveDueBy });
        if (extensionHeldAfter) {
            query.andWhere(NOT_HELD_BY_PENDING_EXTENSION, { heldAfter: extensionHeldAfter });
        }
        return query.getExists();
    }

    private async decide(
        ctx: RequestContext,
        order: Order,
        requestRegistered: boolean,
    ): Promise<CancelDecision> {
        const payments = await findBounded(this.connection.getRepository(ctx, Payment), {
            where: { order: { id: order.id } },
        });
        const fields = order.customFields;
        const dictionary = await this.statuses.dictionary(ctx);
        const facts = {
            orderState: order.state,
            erpStatus: erpStageFacts(dictionary, fields.erpStatus),
            erpOrderId: fields.erpOrderId ?? null,
            latestFulfillmentState: fields.latestFulfillmentState ?? null,
            hasSettledPayment: payments.some(p => p.state === 'Settled'),
            cancelRequestStatus: fields.cancelRequestStatus ?? null,
            submission: 'none' as const,
            requestRegistered,
        };
        const first = decideCancellation(facts);
        if (first.action !== 'cancel-without-event') return first;

        const port = this.portRegistry.get();
        const submission = await port.submissionState(ctx, String(order.id));
        const decision = decideCancellation({ ...facts, submission });
        if (decision.action !== 'skip-pending-and-cancel') return decision;

        const skipped = await port.skipPendingSubmission(
            ctx,
            String(order.id),
            'order cancelled before it was sent',
        );
        return skipped ? decision : decideCancellation({ ...facts, submission: 'sent' });
    }

    private async perform(
        ctx: RequestContext,
        order: Order,
        reason: CancelReason,
        decision: CancelDecision,
    ): Promise<CancelOutcome> {
        const repo = this.connection.getRepository(ctx, Order);
        switch (decision.action) {
            case 'already-cancelled':
                return { kind: 'already-cancelled' };
            case 'already-requested':
                return { kind: 'already-requested' };
            case 'leave-to-erp':
                return { kind: 'left-to-erp' };
            case 'refuse':
                return { kind: 'not-cancellable', reason: decision.reason };
            case 'skip-pending-and-cancel':
            case 'cancel-without-event':
            case 'cancel-rejected-locally':
                await this.cancelLocally(ctx, order, reason);
                return { kind: 'cancelled', eventSent: false };
            case 'request-only':
            case 'request-and-cancel': {
                await this.requestCancel(ctx, order);
                await repo.update(order.id, {
                    customFields: {
                        cancelRequestedAt: new Date(),
                        cancelReason: reason,
                        cancelRequestStatus: 'REQUESTED',
                    },
                });
                if (decision.action === 'request-only') return { kind: 'cancel-requested' };
                await this.cancelLocally(ctx, order, reason);
                return { kind: 'cancelled', eventSent: true };
            }
        }
    }

    private async requestCancel(ctx: RequestContext, order: Order): Promise<void> {
        const orderUuid = order.customFields.uuid;
        if (!orderUuid) throw new OrderNotEligibleError(`Order ${order.code} has no uuid`);
        await this.portRegistry.get().requestCancel(ctx, {
            orderId: String(order.id),
            orderUuid,
            orderCode: order.code,
            repeat: order.customFields.cancelRequestStatus === 'REFUSED',
        });
    }
}
