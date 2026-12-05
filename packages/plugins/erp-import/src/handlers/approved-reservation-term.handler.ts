import { Injectable } from '@nestjs/common';
import { Order, RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { ReservationService } from '@mivend/plugin-reservation';

import type { ApprovedReservationTermRecord } from '../types-staff-records';

// Reserving is idempotent per order, so a repeated record changes nothing.
@Injectable()
export class ApprovedReservationTermHandler {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly reservations: ReservationService,
    ) {}

    async upsert(ctx: RequestContext, record: ApprovedReservationTermRecord): Promise<void> {
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { code: record.orderCode } });
        if (!order) throw new UserInputError(`No order with code "${record.orderCode}"`);
        await this.reservations.reserveOrder(ctx, order.id, record.days, 'manual');
    }
}
