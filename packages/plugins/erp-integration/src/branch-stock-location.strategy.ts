import { Logger } from '@nestjs/common';
import {
    AvailableStock,
    BaseStockLocationStrategy,
    Injector,
    LocationWithQuantity,
    OrderLine,
    RequestContext,
    StockLevel,
    StockLocation,
} from '@vendure/core';
import { ID } from '@vendure/common/lib/shared-types';
import { freeQuantity, ReservationAvailabilityService } from '@mivend/plugin-reservation';
import { ctxQuery } from 'shared';

import { lockModifyingOrder } from './modifying-order-locks';

const loggerCtx = 'BranchStockLocationStrategy';

// Branch is a soft grouping, not a Channel partition: MultiChannelStockLocationStrategy doesn't fit.
// Uses order.customFields.branchId, resolved once at order time; stable if the trading point changes.
export class BranchStockLocationStrategy extends BaseStockLocationStrategy {
    private availabilityService!: ReservationAvailabilityService;

    init(injector: Injector): void {
        super.init(injector);
        this.availabilityService = injector.get(ReservationAvailabilityService);
    }

    getAvailableStock(
        _ctx: RequestContext,
        _productVariantId: ID,
        stockLevels: StockLevel[],
    ): AvailableStock {
        // Same per-location formula as ATP; local reservations are not visible to this sync hook.
        let free = 0;
        for (const stockLevel of stockLevels) {
            free += freeQuantity(
                stockLevel.stockOnHand,
                stockLevel.stockAllocated,
                0,
                stockLevel.customFields?.erpAvailableQuantity,
            );
        }
        return { stockOnHand: free, stockAllocated: 0 };
    }

    async forRelease(
        ctx: RequestContext,
        stockLocations: StockLocation[],
        orderLine: OrderLine,
        quantity: number,
    ): Promise<LocationWithQuantity[]> {
        await lockModifyingOrder(this.connection, ctx, orderLine.id);
        return super.forRelease(ctx, stockLocations, orderLine, quantity);
    }

    async forCancellation(
        ctx: RequestContext,
        stockLocations: StockLocation[],
        orderLine: OrderLine,
        quantity: number,
    ): Promise<LocationWithQuantity[]> {
        await lockModifyingOrder(this.connection, ctx, orderLine.id);
        return super.forCancellation(ctx, stockLocations, orderLine, quantity);
    }

    async forAllocation(
        ctx: RequestContext,
        stockLocations: StockLocation[],
        orderLine: OrderLine,
        quantity: number,
    ): Promise<LocationWithQuantity[]> {
        await lockModifyingOrder(this.connection, ctx, orderLine.id);
        // Placement rejects an order with no resolvable branch before allocation (erp-order), so reaching here is a bug.
        // Never fall back to a non-branch-scoped StockLocation; throw instead.
        if (stockLocations.length === 0) {
            const message = `orderLine ${orderLine.id}: cannot allocate stock, no StockLocation exists at all`;
            Logger.error(message, loggerCtx);
            throw new Error(message);
        }

        const branchLocations = await this.getBranchStockLocations(ctx, orderLine, stockLocations);
        if (branchLocations.length === 0) {
            const branchId = await this.getOrderBranchId(ctx, orderLine);
            const message = `orderLine ${orderLine.id}: no branch-scoped StockLocation resolved for branchId=${branchId ?? 'null'}`;
            Logger.error(message, loggerCtx);
            throw new Error(message);
        }

        const best = await this.pickLocationWithMostAvailableStock(
            ctx,
            branchLocations,
            orderLine.productVariantId,
        );
        // Only stock that exists is allocated: an over-stock remainder must not hide goods from other orders.
        const allocatable = Math.min(quantity, best.available);
        return allocatable > 0 ? [{ location: best.location, quantity: allocatable }] : [];
    }

    private async getBranchStockLocations(
        ctx: RequestContext,
        orderLine: OrderLine,
        stockLocations: StockLocation[],
    ): Promise<StockLocation[]> {
        const branchId = await this.getOrderBranchId(ctx, orderLine);
        if (!branchId) return [];

        const branchLocationIds = new Set(
            await this.availabilityService.findBranchStockLocationIds(ctx, branchId),
        );
        if (branchLocationIds.size === 0) return [];

        return stockLocations.filter(location => branchLocationIds.has(String(location.id)));
    }

    private async getOrderBranchId(
        ctx: RequestContext,
        orderLine: OrderLine,
    ): Promise<string | null> {
        // On ctx: the order-placement transaction may hold this order's uncommitted branch.
        const rows = await ctxQuery<Array<{ branchId: string | null }>>(
            this.connection,
            ctx,
            `SELECT o."customFieldsBranchid" AS "branchId"
               FROM order_line ol INNER JOIN "order" o ON o.id = ol."orderId"
              WHERE ol.id = $1`,
            [orderLine.id],
        );
        return rows[0]?.branchId ?? null;
    }

    private async pickLocationWithMostAvailableStock(
        ctx: RequestContext,
        locations: StockLocation[],
        productVariantId: ID,
    ): Promise<{ location: StockLocation; available: number }> {
        let best = locations[0];
        let bestAvailable = -Infinity;
        for (const location of locations) {
            const stockLevel = await this.connection
                .getRepository(ctx, StockLevel)
                .findOne({ where: { productVariantId, stockLocationId: location.id } });
            const available = freeQuantity(
                stockLevel?.stockOnHand ?? 0,
                stockLevel?.stockAllocated ?? 0,
                0,
                stockLevel?.customFields?.erpAvailableQuantity,
            );
            if (available > bestAvailable) {
                bestAvailable = available;
                best = location;
            }
        }
        return { location: best, available: bestAvailable };
    }
}
