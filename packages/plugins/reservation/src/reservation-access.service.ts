import { Injectable } from '@nestjs/common';
import type { ID } from '@vendure/common/lib/shared-types';
import { Order, RequestContext, UserInputError } from '@vendure/core';
import { OrderVisibilityService } from '@mivend/plugin-erp-order';

// Backend scope guards for staff reads: a permission alone never exposes another scope's data.
@Injectable()
export class ReservationAccessService {
    constructor(private readonly visibility: OrderVisibilityService) {}

    async findVisibleOrder(ctx: RequestContext, orderId: ID): Promise<Order> {
        const qb = await this.visibility.buildVisibleOrdersQuery(ctx);
        const order = await qb.andWhere(`${qb.alias}.id = :orderId`, { orderId }).getOne();
        if (!order) throw new UserInputError('Order not found');
        return order;
    }
}
