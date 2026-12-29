import { Injectable } from '@nestjs/common';
import type { ID } from '@vendure/common/lib/shared-types';
import { RequestContext } from '@vendure/core';

import { OrderContractOption, OrderContractService } from './order-contract.service';
import { OrderLineEditService } from './order-line-edit.service';
import type { LineAvailability } from './order-line-availability.port';
import { ReservationAccessService } from './reservation-access.service';

// Reads of one order: the reporting team's orders are visible like in the order list (#522).
@Injectable()
export class OrderReadService {
    constructor(
        private access: ReservationAccessService,
        private contractService: OrderContractService,
        private edits: OrderLineEditService,
    ) {}

    async contracts(ctx: RequestContext, orderId: ID): Promise<OrderContractOption[]> {
        const order = await this.access.findVisibleOrder(ctx, orderId, true);
        return this.contractService.options(
            ctx,
            order.customerId,
            order.customFields?.selectedContractId,
        );
    }

    async availability(
        ctx: RequestContext,
        orderId: ID,
    ): Promise<Array<LineAvailability & { step: number }>> {
        await this.access.findVisibleOrder(ctx, orderId, true);
        return this.edits.availabilityRows(ctx, orderId);
    }
}
