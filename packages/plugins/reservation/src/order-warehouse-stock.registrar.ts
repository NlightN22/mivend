import { Injectable, OnModuleInit } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CheckRegistry } from '@mivend/plugin-checks';
import { findBounded } from 'shared';

import { Reservation } from './entities/reservation.entity';
import { ORDER_SUBJECT_TYPE } from './order-check-subject';
import type { OrderCheckSubject } from './order-check-subject';
import { ORDER_WAREHOUSE_STOCK, evaluateWarehouseStock } from './order-warehouse-stock.check';
import { ReservationAvailabilityService } from './reservation-availability.service';

// Rule text: docs/order-flow.md "Reserve what is free". Warns only: the ERP takes a short order.
@Injectable()
export class OrderWarehouseStockRegistrar implements OnModuleInit {
    constructor(
        private registry: CheckRegistry,
        private connection: TransactionalConnection,
        private availability: ReservationAvailabilityService,
    ) {}

    onModuleInit(): void {
        this.registry.registerCheck<OrderCheckSubject>({
            code: ORDER_WAREHOUSE_STOCK,
            subjectType: ORDER_SUBJECT_TYPE,
            stages: ['checkout', 'pre-reserve', 'pre-send-to-erp', 'on-edit'],
            description: 'The branch warehouses cannot cover the ordered quantity of a line.',
            evaluate: async (subject, { ctx }) =>
                evaluateWarehouseStock(subject, await this.obtainable(ctx, subject)),
        });
    }

    // No branch or no branch warehouse means unknown, never a finding.
    async obtainable(
        ctx: RequestContext,
        subject: OrderCheckSubject,
    ): Promise<Map<string, number>> {
        if (!subject.branchId || subject.lines.length === 0) return new Map();
        const locationIds = await this.availability.findBranchStockLocationIds(
            ctx,
            subject.branchId,
        );
        if (locationIds.length === 0) return new Map();
        const free = await this.availability.getFreeByLocation(
            ctx,
            [...new Set(subject.lines.map(l => l.productVariantId))],
            locationIds,
        );
        const held = await this.heldByLine(ctx, subject.orderId);
        return new Map(
            subject.lines.map(line => [
                line.lineId,
                (held.get(line.lineId) ?? 0) +
                    Math.max(0, ...(free.get(line.productVariantId)?.values() ?? [])),
            ]),
        );
    }

    // A reserve the ERP took over still covers the order: its free stock already excludes it.
    private async heldByLine(ctx: RequestContext, orderId: string): Promise<Map<string, number>> {
        const rows = await findBounded(this.connection.getRepository(ctx, Reservation), {
            where: { orderId },
        });
        const held = new Map<string, number>();
        for (const r of rows) {
            if (r.status !== 'active' && !r.erpHandedOverAt) continue;
            held.set(r.orderLineId, (held.get(r.orderLineId) ?? 0) + r.quantity);
        }
        return held;
    }
}
