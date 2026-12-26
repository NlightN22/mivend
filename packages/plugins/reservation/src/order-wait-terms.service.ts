import { Injectable } from '@nestjs/common';
import { Order, Payment, RequestContext, TransactionalConnection } from '@vendure/core';
import { BranchSettingsService } from '@mivend/plugin-access-control';
import { PLACEMENT_KEY, findBounded, type PlacementMetadata } from 'shared';
import { In } from 'typeorm';

import { Reservation } from './entities/reservation.entity';
import { ReservationTermRequest } from './entities/reservation-term-request.entity';
import { OrderPrepaidPortRegistry } from './order-prepaid.port';
import { ceilingFor } from './reservation-days-ceiling';
import { ReservationSettings } from './reservation-settings';
import { orderWaitTerms, type OrderWaitTerms } from './order-wait-terms';

const INACTIVE_PAYMENT_STATES = ['Cancelled', 'Declined', 'Error'];

// Loads the stored facts of one order for the pure term function; reads only, never writes.
@Injectable()
export class OrderWaitTermsService {
    constructor(
        private connection: TransactionalConnection,
        private settings: ReservationSettings,
        private branchSettings: BranchSettingsService,
        private prepaid: OrderPrepaidPortRegistry,
    ) {}

    async termsOfId(ctx: RequestContext, orderId: string): Promise<OrderWaitTerms | null> {
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: orderId } });
        return order ? this.termsOf(ctx, order) : null;
    }

    async termsOf(ctx: RequestContext, order: Order): Promise<OrderWaitTerms> {
        const orderId = String(order.id);
        const payments = await findBounded(this.connection.getRepository(ctx, Payment), {
            where: { order: { id: order.id } },
        });
        const rows = await findBounded(this.connection.getRepository(ctx, Reservation), {
            where: { orderId },
        });
        const submitted = await this.connection
            .getRepository(ctx, ReservationTermRequest)
            .count({ where: { orderId, status: In(['submitted']) } });
        const fields = order.customFields;
        const placement = payments
            .filter(p => !INACTIVE_PAYMENT_STATES.includes(p.state) && p.metadata?.[PLACEMENT_KEY])
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0]?.metadata?.[
            PLACEMENT_KEY
        ] as PlacementMetadata | undefined;
        const prepaid = await this.prepaid.isPrepaid(ctx, orderId);
        const effective = await this.branchSettings.resolveEffective(ctx, fields?.branchId ?? null);
        const now = new Date();
        const real = rows.filter(r => r.creationMethod !== 'soft-hold');
        const soft = rows.filter(r => r.status === 'soft' && r.expiresAt > now);
        return orderWaitTerms({
            now,
            orderState: order.state,
            reservationState: fields?.reservationState ?? null,
            approvalState:
                (fields as { approvalState?: string } | undefined)?.approvalState ?? null,
            isExternal: fields?.isExternal === true,
            erpOrderId: fields?.erpOrderId ?? null,
            placedAt: order.orderPlacedAt ? new Date(order.orderPlacedAt) : null,
            route: placement?.route ?? null,
            placementReserveDays: placement?.reserveDays ?? null,
            defaultDays: this.settings.defaultReservationDays(),
            ceilingDays: ceilingFor(effective, prepaid).days,
            prepaid,
            settledPayment: payments.some(p => p.state === 'Settled'),
            activeReserves: real.filter(r => r.status === 'active'),
            failureReason: fields?.reservationFailureReason ?? null,
            exportDataWaitDays: this.settings.exportDataMissingWaitDays(),
            warningDays: this.settings.cancelWarningDays(),
            softHoldUntil: soft.length
                ? new Date(Math.max(...soft.map(r => r.expiresAt.getTime())))
                : null,
            termRequestSubmitted: submitted > 0,
            endReminderDays: this.settings.endReminderDays(),
            prepaidReleaseAfterEndDays: this.settings.prepaidReleaseAfterEndDays(),
        });
    }
}
