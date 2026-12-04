import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
    OrderWarehouseStockRegistrar,
    ReservationAvailabilityService,
} from '@mivend/plugin-reservation';

import { createOrderChecksWorld, resetWorld } from './order-checks.harness';
import type { OrderChecksWorld } from './order-checks.harness';

// Real Postgres: free stock is the shared ATP query over stock_level and active reservations.
let w: OrderChecksWorld;
const CODE = 'order.warehouse-stock';

beforeAll(async () => {
    w = await createOrderChecksWorld('erp_order_warehouse_stock');
    const availability = new ReservationAvailabilityService(w.connection, {} as never);
    availability.findBranchStockLocationIds = async () => ['1'];
    new OrderWarehouseStockRegistrar(w.registry, w.connection, availability).onModuleInit();
});
afterAll(async () => {
    await w?.close();
});
beforeEach(async () => {
    await resetWorld(w);
});

const order = async (onHand: number): Promise<string> => {
    const orderId = await w.seedOrder([{ sku: 'A', productErpId: 'p-1', quantity: 5 }]);
    await w.dataSource.query(
        `INSERT INTO stock_level ("productVariantId", "stockLocationId", "stockOnHand") VALUES (1, 1, $1)`,
        [onHand],
    );
    return orderId;
};

const reserve = (orderId: string, status: string, handedOver: boolean): Promise<unknown> =>
    w.dataSource.query(
        `INSERT INTO reservation ("orderId", "orderLineId", "productVariantId", "stockLocationId", quantity, status, "creationMethod", "erpHandedOverAt")
         VALUES ($1, '1', '1', '1', 3, $2, 'auto', CASE WHEN $3 THEN now() END)`,
        [orderId, status, handedOver],
    );

const shortage = async (orderId: string): Promise<unknown> => {
    const { findings } = await w.orderChecks.run(w.ctx, orderId, 'on-edit');
    return findings.find(f => f.checkCode === CODE)?.facts.available;
};

describe('order.warehouse-stock on a real order', () => {
    it('warns, without holding, when free stock is short', async () => {
        const orderId = await order(2);
        const run = await w.orderChecks.run(w.ctx, orderId, 'pre-reserve');
        expect(run.findings.find(f => f.checkCode === CODE)?.facts.available).toBe(2);
        expect(await w.orderChecks.isHeld(w.ctx, orderId)).toBe(false);
    });

    it("counts the order's own active reserve as covering it", async () => {
        const orderId = await order(5);
        await reserve(orderId, 'active', false);
        expect(await shortage(orderId)).toBeUndefined();
    });

    it("counts the order's own soft hold, which free stock already excludes", async () => {
        const orderId = await order(5);
        await reserve(orderId, 'soft', false);
        expect(await shortage(orderId)).toBeUndefined();
    });

    it('ignores a hand-over from an earlier reserve cycle', async () => {
        const orderId = await order(2);
        await reserve(orderId, 'released', true);
        await reserve(orderId, 'active', false);
        await w.dataSource.query(
            `UPDATE reservation SET "reservationGeneration" = 2, quantity = 1 WHERE status = 'active'`,
        );
        expect(await shortage(orderId)).toBe(2);
    });

    it('counts a reserve the ERP took over, but not an expired one', async () => {
        const orderId = await order(2);
        await reserve(orderId, 'released', true);
        expect(await shortage(orderId)).toBeUndefined();
        await w.dataSource.query(
            `UPDATE reservation SET "erpHandedOverAt" = NULL, status = 'expired'`,
        );
        expect(await shortage(orderId)).toBe(2);
    });
});
