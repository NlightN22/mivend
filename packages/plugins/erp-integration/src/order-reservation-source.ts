import { Injectable } from '@nestjs/common';
import type { ID } from '@vendure/common/lib/shared-types';
import { Order, RequestContext, TransactionalConnection } from '@vendure/core';
import {
    ReservationAvailabilityService,
    ReservationService,
    ReservationSettings,
} from '@mivend/plugin-reservation';
import { ctxQuery } from 'shared';

export interface OrderReservationFacts {
    warehouseId: string | null;
    reserveUntil: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// What the ERP payload needs from the reserve: one warehouse and a deadline. A short or unreserved
// order still has both; the ERP reserves what it has by itself (docs/order-flow.md).
@Injectable()
export class OrderReservationSource {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly reservationService: ReservationService,
        private readonly availabilityService: ReservationAvailabilityService,
        private readonly settings: ReservationSettings,
    ) {}

    async load(ctx: RequestContext, order: Order): Promise<OrderReservationFacts> {
        const reservations = (await this.reservationService.findForOrder(ctx, order.id)).filter(
            r => r.status === 'active',
        );
        if (reservations.length === 0) {
            return {
                warehouseId: await this.fallbackWarehouse(ctx, order.customFields?.branchId),
                reserveUntil: new Date(Date.now() + this.reservationDays(order) * DAY_MS),
            };
        }
        // The earliest deadline: the ERP must never keep a reserve past ours.
        const reserveUntil = new Date(Math.min(...reservations.map(r => r.expiresAt.getTime())));
        const warehouseByLocation = await this.warehouseErpIds(
            ctx,
            reservations.map(r => r.stockLocationId),
        );
        const quantityByWarehouse = new Map<string, number>();
        for (const r of reservations) {
            const warehouseId = warehouseByLocation.get(r.stockLocationId);
            if (warehouseId) {
                quantityByWarehouse.set(
                    warehouseId,
                    (quantityByWarehouse.get(warehouseId) ?? 0) + r.quantity,
                );
            }
        }
        // One warehouse per order: the one holding the most reserved quantity, ties broken by id.
        const best = [...quantityByWarehouse.entries()].sort(
            ([idA, qtyA], [idB, qtyB]) => qtyB - qtyA || (idA < idB ? -1 : 1),
        )[0];
        return { warehouseId: best?.[0] ?? null, reserveUntil };
    }

    private reservationDays(order: Order): number {
        const days = order.customFields?.reservationDays;
        return days && days > 0 ? days : this.settings.defaultReservationDays();
    }

    private async fallbackWarehouse(
        ctx: RequestContext,
        branchId?: string | null,
    ): Promise<string | null> {
        if (!branchId) return null;
        const [firstLocationId] = await this.availabilityService.findBranchStockLocationIds(
            ctx,
            branchId,
        );
        if (!firstLocationId) return null;
        return (await this.warehouseErpIds(ctx, [firstLocationId])).get(firstLocationId) ?? null;
    }

    private async warehouseErpIds(
        ctx: RequestContext,
        locationIds: ID[],
    ): Promise<Map<string, string>> {
        const rows = await ctxQuery<Array<{ id: string; warehouseErpId: string | null }>>(
            this.connection,
            ctx,
            `SELECT sl.id, sl."customFieldsWarehouseerpid" AS "warehouseErpId"
               FROM stock_location sl WHERE sl.id = ANY($1::int[])`,
            [[...new Set(locationIds)]],
        );
        const result = new Map<string, string>();
        for (const row of rows) {
            if (row.warehouseErpId) result.set(String(row.id), row.warehouseErpId);
        }
        return result;
    }
}
