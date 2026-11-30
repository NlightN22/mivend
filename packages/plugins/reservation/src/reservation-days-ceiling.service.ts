import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { Order, RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { BranchSettingsService } from '@mivend/plugin-access-control';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { findBounded, isLimitControlled } from 'shared';

import { Reservation } from './entities/reservation.entity';
import { assertWithinCeiling, ceilingFor, totalDaysUntil } from './reservation-days-ceiling';
import type { ReservationCeiling } from './reservation-days-ceiling';

// The longest reservation staff may set, by the order's payment terms and its branch settings (#437).
@Injectable()
export class ReservationDaysCeilingService {
    constructor(
        private connection: TransactionalConnection,
        private counterparties: CounterpartyService,
        private branchSettings: BranchSettingsService,
    ) {}

    // An order with no counterparty has no limit control, so the stricter deferred ceiling applies.
    async forOrder(ctx: RequestContext, order: Order): Promise<ReservationCeiling> {
        const counterparty = order.customerId
            ? await this.counterparties.getForCustomer(ctx, order.customerId)
            : null;
        const settings = await this.branchSettings.resolveEffective(
            ctx,
            order.customFields?.branchId ?? null,
        );
        return ceilingFor(settings, counterparty ? isLimitControlled(counterparty) : true);
    }

    async assertReservable(ctx: RequestContext, order: Order, days: number): Promise<void> {
        assertWithinCeiling(days, await this.forOrder(ctx, order));
    }

    // The total counts from the original reservation, not only the added days.
    async assertExtendable(
        ctx: RequestContext,
        orderId: ID,
        additionalDays: number,
    ): Promise<void> {
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: orderId } });
        if (!order) throw new UserInputError('Order not found');
        const ceiling = await this.forOrder(ctx, order);
        const rows = await findBounded(this.connection.getRepository(ctx, Reservation), {
            where: { orderId: String(orderId), status: 'active' },
        });
        for (const row of rows) {
            assertWithinCeiling(
                totalDaysUntil(row.createdAt, row.expiresAt, additionalDays),
                ceiling,
            );
        }
    }
}
