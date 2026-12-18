import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Order, RequestContext, StockLocation, TransactionalConnection } from '@vendure/core';
import { WarehouseService } from '@mivend/plugin-access-control';
import {
    OrderCheckSubjectLoader,
    OrderLineAvailabilityPortRegistry,
    OrderWarehouseStockRegistrar,
    ReservationAvailabilityService,
} from '@mivend/plugin-reservation';
import type {
    LineAvailability,
    OrderLineAvailabilityPort,
    OrganizationCap,
    WarehouseAvailability,
} from '@mivend/plugin-reservation';

import { OrderCheckDataService } from './order-check-data.service';
import { lineOrganization, organizationBreakdown, organizationCap } from './order-check-data';
import { findBounded } from 'shared';

// The single stock-availability function for order lines (#233): the local free quantity of the branch
// warehouses (the reserve's rule) capped by the stock of the line's own organization (the #237 rule).
@Injectable()
export class OrderLineAvailabilityService
    implements OrderLineAvailabilityPort, OnApplicationBootstrap
{
    constructor(
        private connection: TransactionalConnection,
        private subjects: OrderCheckSubjectLoader,
        private data: OrderCheckDataService,
        private availability: ReservationAvailabilityService,
        private warehouseService: WarehouseService,
        private registry: OrderLineAvailabilityPortRegistry,
        private warehouseStock: OrderWarehouseStockRegistrar,
    ) {}

    onApplicationBootstrap(): void {
        this.registry.register(this);
    }

    async forOrder(ctx: RequestContext, orderId: string): Promise<LineAvailability[]> {
        const subject = await this.subjects.load(ctx, orderId);
        if (!subject) return [];
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: orderId } });
        const data = await this.data.load(ctx, subject);
        const locationIds = order?.customFields?.branchId
            ? await this.availability.findBranchStockLocationIds(ctx, order.customFields.branchId)
            : [];
        const freeByLocation = await this.availability.getFreeByLocation(
            ctx,
            [...new Set(subject.lines.map(l => l.productVariantId))],
            locationIds,
            subject.lines.map(l => l.lineId),
        );
        const warehouseOf = await this.warehouseByLocation(ctx, locationIds);
        const names = new Map(
            (await this.warehouseService.findAll(ctx)).map(w => [w.erpId, w.name ?? null]),
        );

        const obtainable = await this.warehouseStock.obtainable(ctx, subject);

        return subject.lines.map(line => {
            const perWarehouse = new Map<string, number>();
            for (const [locationId, free] of freeByLocation.get(line.productVariantId) ?? []) {
                const warehouse = warehouseOf.get(locationId);
                if (warehouse)
                    perWarehouse.set(warehouse, Math.max(perWarehouse.get(warehouse) ?? 0, free));
            }
            const warehouses: WarehouseAvailability[] = [...perWarehouse].map(
                ([warehouseErpId, free]) => ({
                    warehouseErpId,
                    name: names.get(warehouseErpId) ?? null,
                    free,
                }),
            );
            const warehouseFit = Math.max(0, ...warehouses.map(w => w.free));
            const own = lineOrganization(line, data);
            const organizations = own
                ? organizationBreakdown(own.productErpId, own.storage, data).map(o => ({
                      ...o,
                      selling: o.id === own.organizationId,
                  }))
                : [];
            const orgFit = organizationCap(line, data)?.units ?? Infinity;
            const available = Math.min(warehouseFit, orgFit);
            const fitting = Math.min(line.quantity, available);
            const limitedBy =
                fitting >= line.quantity
                    ? null
                    : orgFit < warehouseFit
                      ? 'organization'
                      : 'warehouse';
            return {
                lineId: line.lineId,
                needed: line.quantity,
                available,
                fitting,
                limitedBy,
                warehouseShort: (obtainable.get(line.lineId) ?? Infinity) < line.quantity,
                warehouses,
                organizations,
            };
        });
    }

    async organizationCaps(
        ctx: RequestContext,
        orderId: string,
        quantityByLocation: Map<string, number>,
    ): Promise<Map<string, OrganizationCap>> {
        const subject = await this.subjects.load(ctx, orderId, quantityByLocation);
        if (!subject) return new Map();
        const data = await this.data.load(ctx, subject);
        return new Map(
            subject.lines.flatMap(line => {
                const cap = organizationCap(line, data);
                return cap ? [[line.lineId, cap] as const] : [];
            }),
        );
    }

    private async warehouseByLocation(
        ctx: RequestContext,
        locationIds: string[],
    ): Promise<Map<string, string>> {
        const wanted = new Set(locationIds);
        const rows = await findBounded(this.connection.getRepository(ctx, StockLocation));
        return new Map(
            rows
                .filter(l => wanted.has(String(l.id)) && l.customFields?.warehouseErpId)
                .map(l => [String(l.id), l.customFields.warehouseErpId as string]),
        );
    }
}
