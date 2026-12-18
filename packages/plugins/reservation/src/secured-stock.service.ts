import { Injectable } from '@nestjs/common';
import { Order, RequestContext, TransactionalConnection } from '@vendure/core';
import { ErpOrderService } from '@mivend/plugin-erp-order';

import {
    OrderLineAvailabilityPortRegistry,
    type OrganizationCap,
} from './order-line-availability.port';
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
        private lineAvailability: OrderLineAvailabilityPortRegistry,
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
                ? { held: new Map<string, number>(), reserved: new Set<string>() }
                : await ownHoldings(this.connection, ctx, order.id);
        const caps =
            order.id == null || order.lines.every(l => own.reserved.has(String(l.id)))
                ? new Map<string, OrganizationCap>()
                : await this.lineAvailability
                      .get()
                      .organizationCaps(ctx, String(order.id), bestLocations(order, free));
        return { free, ...own, caps };
    }
}

// Where each line would most likely be taken from: the order warehouse is the one holding the most.
function bestLocations(order: Order, free: Map<string, Map<string, number>>): Map<string, number> {
    const quantities = new Map<string, number>();
    for (const line of order.lines) {
        const [best] = [...(free.get(String(line.productVariantId)) ?? [])].sort(
            (a, b) => b[1] - a[1],
        );
        if (best) quantities.set(best[0], (quantities.get(best[0]) ?? 0) + line.quantity);
    }
    return quantities;
}
