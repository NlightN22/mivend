import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { Order, RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { BranchSettingsService } from '@mivend/plugin-access-control';
import { findBounded } from 'shared';

import { Reservation } from './entities/reservation.entity';
import { OrderPrepaidPortRegistry } from './order-prepaid.port';
import {
    assertExtensionWithinCeiling,
    assertWithinCeiling,
    ceilingFor,
    clampToCeiling,
    totalDaysUntil,
} from './reservation-days-ceiling';
import type { ReservationCeiling } from './reservation-days-ceiling';

// The longest any reservation may last: by whether the order is prepaid and its branch settings (docs/reservation-policy.md).
@Injectable()
export class ReservationDaysCeilingService {
    constructor(
        private connection: TransactionalConnection,
        private prepaid: OrderPrepaidPortRegistry,
        private branchSettings: BranchSettingsService,
    ) {}

    async forOrder(ctx: RequestContext, order: Order): Promise<ReservationCeiling> {
        const settings = await this.branchSettings.resolveEffective(
            ctx,
            order.customFields?.branchId ?? null,
        );
        return ceilingFor(settings, await this.prepaid.isPrepaid(ctx, String(order.id)));
    }

    async assertReservable(ctx: RequestContext, order: Order, days: number): Promise<void> {
        assertWithinCeiling(days, await this.forOrder(ctx, order));
    }

    async clampDays(ctx: RequestContext, order: Order, days: number): Promise<number> {
        return clampToCeiling(days, await this.forOrder(ctx, order));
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
            assertExtensionWithinCeiling(
                totalDaysUntil(row.createdAt, row.expiresAt, additionalDays),
                ceiling,
            );
        }
    }
}
