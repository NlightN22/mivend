import { Injectable } from '@nestjs/common';
import { Order, RequestContext, TransactionalConnection } from '@vendure/core';
import { ErpOrderService } from '@mivend/plugin-erp-order';

import { ownHoldings } from './own-holdings';
import { ReservationAvailabilityService } from './reservation-availability.service';
import type { StockSnapshot } from './secured-quantity';

// What an order could secure now, from the warehouses its reservation would take.
@Injectable()
export class SecuredStockService {
    constructor(
        private connection: TransactionalConnection,
        private availability: ReservationAvailabilityService,
        private erpOrders: ErpOrderService,
    ) {}

    // No servicing branch or no branch warehouse means nothing can be reserved, so nothing is free.
    async snapshot(
        ctx: RequestContext,
        order: Order,
        variantIds: string[],
    ): Promise<StockSnapshot> {
        const branchId = await this.erpOrders.servicingBranchOf(ctx, order);
        const locationIds = branchId
            ? await this.availability.findBranchStockLocationIds(ctx, branchId)
            : [];
        const free = locationIds.length
            ? await this.availability.getFreeByLocation(
                  ctx,
                  variantIds,
                  locationIds,
                  order.lines.filter(l => l.id != null).map(l => String(l.id)),
              )
            : new Map<string, Map<string, number>>();
        const own =
            order.id == null
                ? { held: new Map<string, number>(), reserved: false }
                : await ownHoldings(this.connection, ctx, order.id);
        return { free, ...own };
    }
}
