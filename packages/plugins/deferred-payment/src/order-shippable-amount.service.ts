import { Injectable } from '@nestjs/common';
import { Order, OrderLine, RequestContext, TransactionalConnection } from '@vendure/core';
import { ReservationAvailabilityService, Reservation } from '@mivend/plugin-reservation';
import { findBounded } from 'shared';

import { UNCONFIRMED_ERP_STATUSES_SQL } from './open-deferred-exposure.service';
import { shippableOrderKopecks } from './shippable-amount';

// Read-only: no locks, no writes. Warehouse stock only; organization stock is deliberately ignored.
@Injectable()
export class OrderShippableAmountService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly availability: ReservationAvailabilityService,
    ) {}

    // What can actually ship of the order now, in kopecks (the credit limit is judged on this amount).
    async forOrder(ctx: RequestContext, order: Order, branchId: string | null): Promise<number> {
        const lines = await findBounded(this.connection.getRepository(ctx, OrderLine), {
            where: { order: { id: order.id } },
        });
        const available = await this.freeStockByLine(ctx, order, lines, branchId);
        const shippable = lines.map((line, i) => ({
            quantity: line.quantity,
            totalWithTax: line.proratedLinePriceWithTax,
            available: available[i],
        }));
        return shippableOrderKopecks(shippable, order.shippingWithTax ?? 0);
    }

    // A finished order (cancelled or shipped) is not judged on today's stock: it equals the ordered total.
    async forDisplay(ctx: RequestContext, order: Order): Promise<number> {
        if (order.state === 'Cancelled' || !(await this.isOpen(ctx, order))) {
            return order.totalWithTax;
        }
        const branchId =
            (order.customFields as { branchId?: string | null } | undefined)?.branchId ?? null;
        return this.forOrder(ctx, order, branchId);
    }

    private async isOpen(ctx: RequestContext, order: Order): Promise<boolean> {
        const rows: unknown[] = await this.connection.getRepository(ctx, Order).query(
            `SELECT 1 FROM "order" o WHERE o.id = $1 AND (o."customFieldsErpstatus" IS NULL
                 OR o."customFieldsErpstatus" IN (${UNCONFIRMED_ERP_STATUSES_SQL}))`,
            [order.id],
        );
        return rows.length > 0;
    }

    // The single free-stock read (on hand minus the reserve the stock stream carries); swap it for a better source.
    private async freeStockByLine(
        ctx: RequestContext,
        order: Order,
        lines: OrderLine[],
        branchId: string | null,
    ): Promise<number[]> {
        if (lines.length === 0) return [];
        const variantIds = [...new Set(lines.map(l => String(l.productVariantId)))];
        const locationIds = await this.availability.resolveStockLocationIds(ctx, branchId);
        const free = await this.availability.getFreeByLocation(ctx, variantIds, locationIds);
        const own = await findBounded(this.connection.getRepository(ctx, Reservation), {
            where: { orderId: String(order.id), status: 'active' },
        });
        return lines.map(line => {
            const byLocation = free.get(String(line.productVariantId)) ?? new Map<string, number>();
            const reserved = own.filter(r => r.orderLineId === String(line.id));
            const locations = new Set([
                ...byLocation.keys(),
                ...reserved.map(r => r.stockLocationId),
            ]);
            // A line reserves one location, so the best single location covers it, counting its own hold.
            const best = Math.max(
                0,
                ...[...locations].map(
                    loc =>
                        (byLocation.get(loc) ?? 0) +
                        reserved
                            .filter(r => r.stockLocationId === loc)
                            .reduce((sum, r) => sum + r.quantity, 0),
                ),
            );
            return best;
        });
    }
}
