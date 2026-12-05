import { Injectable } from '@nestjs/common';
import { ctxQueryBounded } from 'shared';
import {
    Order,
    OrderLine,
    RequestContext,
    StockMovementService,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';

interface LineAllocation {
    allocated: boolean;
    net: number;
}

// Staff edits write lines directly, bypassing Vendure's order-modification hooks; sync allocation from movement rows.
// ALLOCATION/RELEASE store +qty; SALE stores -qty and takes q out of stockAllocated AND stockOnHand (core 3.7.3).
@Injectable()
export class OrderLineStockSyncService {
    constructor(
        private connection: TransactionalConnection,
        private stockMovement: StockMovementService,
    ) {}

    async changeQuantity(
        ctx: RequestContext,
        order: Order,
        line: OrderLine,
        delta: number,
    ): Promise<void> {
        if (delta === 0) return;
        const current = await this.allocationOf(ctx, line.id);
        // A placed line may hold no allocation at all: it was ordered with nothing in stock.
        if (!current.allocated && !order.orderPlacedAt) return;
        if (delta > 0) {
            await this.stockMovement.createAllocationsForOrderLines(ctx, [
                { orderLineId: line.id, quantity: delta },
            ]);
            return;
        }
        // Allocation may cover only part of the line; only what exceeds the new quantity is given back.
        const release = Math.min(-delta, current.net - (line.quantity + delta));
        if (release > 0) await this.release(ctx, line, release);
    }

    // A new line follows its siblings: allocated when the placed order's other lines are.
    async addQuantity(
        ctx: RequestContext,
        order: Order,
        line: OrderLine,
        quantity: number,
    ): Promise<void> {
        const owners = order.orderPlacedAt ? [] : order.lines.filter(l => l.id != null);
        if (order.orderPlacedAt) {
            await this.stockMovement.createAllocationsForOrderLines(ctx, [
                { orderLineId: line.id, quantity },
            ]);
            return;
        }
        for (const owner of owners) {
            if ((await this.allocationOf(ctx, owner.id)).allocated) {
                await this.stockMovement.createAllocationsForOrderLines(ctx, [
                    { orderLineId: line.id, quantity },
                ]);
                return;
            }
        }
    }

    // A line with stock movements cannot be deleted (foreign key); once the allocation is released its
    // allocation and release rows net to zero, so they are dropped with it.
    async removeLine(ctx: RequestContext, _order: Order, line: OrderLine): Promise<void> {
        const { net } = await this.allocationOf(ctx, line.id);
        if (net > 0) await this.release(ctx, line, net);
        const repo = this.connection.getRepository(ctx, OrderLine);
        await repo.query(
            `DELETE FROM stock_movement WHERE "orderLineId" = $1 AND type IN ('ALLOCATION', 'RELEASE')`,
            [line.id],
        );
        await repo.remove(line);
    }

    private async release(ctx: RequestContext, line: OrderLine, quantity: number): Promise<void> {
        await this.stockMovement.createReleasesForOrderLines(ctx, [
            { orderLineId: line.id, quantity },
        ]);
    }

    private async allocationOf(ctx: RequestContext, lineId: unknown): Promise<LineAllocation> {
        const rows = await ctxQueryBounded<{ type: string; total: string; locations: string }>(
            this.connection,
            ctx,
            `SELECT type, COALESCE(SUM(quantity), 0) AS total,
                    COUNT(DISTINCT "stockLocationId") AS locations FROM stock_movement
              WHERE "orderLineId" = $1 AND type IN ('ALLOCATION', 'RELEASE', 'SALE') GROUP BY type`,
            [lineId],
            10,
        );
        // Vendure stores a RELEASE row's full quantity once per location, so a split line would be miscounted: refuse.
        if (rows.some(r => Number(r.locations) > 1)) {
            throw new UserInputError(
                'The line is allocated across several stock locations; adjust it in the ERP flow instead',
            );
        }
        const sum = (type: string): number => Number(rows.find(r => r.type === type)?.total ?? 0);
        return {
            allocated: rows.some(r => r.type === 'ALLOCATION'),
            net: sum('ALLOCATION') - sum('RELEASE') + sum('SALE'),
        };
    }
}
