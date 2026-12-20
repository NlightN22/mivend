import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Order } from '@vendure/core';
import {
    ReservationAvailabilityService,
    SecuredStockService,
    secureLines,
} from '@mivend/plugin-reservation';

import { createOrderChecksWorld, resetWorld } from './order-checks.harness';
import type { OrderChecksWorld } from './order-checks.harness';

// Real Postgres: what one order line may count towards a threshold before and after a reservation (#514).
let w: OrderChecksWorld;
let stock: SecuredStockService;
let branch: string | null = 'b-1';
let caps = new Map<string, { pool: string; units: number }>();

beforeAll(async () => {
    w = await createOrderChecksWorld('erp_secured_stock');
    const availability = new ReservationAvailabilityService(w.connection, {} as never);
    availability.findBranchStockLocationIds = async () => ['1'];
    stock = new SecuredStockService(
        w.connection,
        availability,
        {
            servicingBranchOf: async () => branch,
        } as never,
        { get: () => ({ organizationCaps: async () => caps }) } as never,
    );
});
afterAll(async () => {
    await w?.close();
});
beforeEach(async () => {
    branch = 'b-1';
    caps = new Map();
    await resetWorld(w);
});

const seed = async (onHand: number): Promise<string> => {
    const orderId = await w.seedOrder([{ sku: 'A', productErpId: 'p-1', quantity: 5 }]);
    await w.dataSource.query(
        `INSERT INTO stock_level ("productVariantId", "stockLocationId", "stockOnHand") VALUES (1, 1, $1)`,
        [onHand],
    );
    return orderId;
};

const reserve = (orderId: string, status: string, quantity = 2): Promise<unknown> =>
    w.dataSource.query(
        `INSERT INTO reservation ("orderId", "orderLineId", "productVariantId", "stockLocationId", quantity, status, "creationMethod")
         VALUES ($1, '1', '1', '1', $3, $2, 'auto')`,
        [orderId, status, quantity],
    );

const secured = async (orderId: string): Promise<number> => {
    const order = { id: orderId, lines: [{ id: 1 }] } as unknown as Order;
    const snapshot = await stock.snapshot(w.ctx, order, ['1']);
    return secureLines(snapshot, [{ lineId: '1', variantId: '1', quantity: 5 }])[0];
};

describe('secured quantity of an order line', () => {
    it('is the free stock before a reservation, and nothing without a servicing branch', async () => {
        const orderId = await seed(3);
        expect(await secured(orderId)).toBe(3);
        branch = null;
        expect(await secured(orderId)).toBe(0);
    });

    it('is limited by the organization stock of the line before a reservation only', async () => {
        const orderId = await seed(10);
        caps = new Map([['1', { pool: 'org:p-1', units: 1 }]]);
        expect(await secured(orderId)).toBe(1);
        await reserve(orderId, 'active');
        expect(await secured(orderId)).toBe(2);
    });

    it('adds a soft hold to what is still free', async () => {
        const orderId = await seed(3);
        await reserve(orderId, 'soft');
        expect(await secured(orderId)).toBe(3);
    });

    it('is the reserved quantity after a reservation, whatever is free', async () => {
        const orderId = await seed(100);
        await reserve(orderId, 'active');
        expect(await secured(orderId)).toBe(2);
    });

    it('counts a fully reserved line in full when the warehouse has nothing left', async () => {
        const orderId = await seed(5);
        await reserve(orderId, 'active', 5);
        expect(await secured(orderId)).toBe(5);
    });
});
