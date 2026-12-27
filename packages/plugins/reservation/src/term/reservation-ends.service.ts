import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { OrderVisibilityService } from '@mivend/plugin-erp-order';

import { Reservation } from '../entities/reservation.entity';

const MAX_ORDERS = 100;

@Injectable()
export class ReservationEndsService {
    constructor(
        private connection: TransactionalConnection,
        private visibility: OrderVisibilityService,
    ) {}

    // One aggregate for a whole list page, narrowed to the caller's visible orders.
    async forOrders(
        ctx: RequestContext,
        orderIds: ID[],
    ): Promise<Array<{ orderId: string; endsAt: Date }>> {
        if (orderIds.length > MAX_ORDERS) {
            throw new UserInputError(`At most ${MAX_ORDERS} orders per request`);
        }
        if (orderIds.length === 0) return [];
        const orders = await this.visibility.buildReadableOrdersQuery(ctx);
        const visible: Array<{ id: number }> = await orders
            .andWhere(`${orders.alias}.id IN (:...endOrderIds)`, { endOrderIds: orderIds })
            .select(`${orders.alias}.id`, 'id')
            .limit(MAX_ORDERS)
            .getRawMany();
        if (visible.length === 0) return [];
        return this.connection
            .getRepository(ctx, Reservation)
            .createQueryBuilder('r')
            .select('r.orderId', 'orderId')
            .addSelect('MAX(r.expiresAt)', 'endsAt')
            .where(`r.status = 'active' AND r.orderId IN (:...ids)`, {
                ids: visible.map(row => String(row.id)),
            })
            .groupBy('r.orderId')
            .limit(MAX_ORDERS)
            .getRawMany<{ orderId: string; endsAt: Date }>();
    }
}
