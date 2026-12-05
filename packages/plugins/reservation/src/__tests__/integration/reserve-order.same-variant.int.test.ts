import { describe, expect, it } from 'vitest';

import {
    mockCtx,
    TestOrder,
    TestOrderLine,
    TestStockLevel,
    useReserveOrderHarness,
} from './reserve-order.harness';

const h = useReserveOrderHarness('reserve_order_same_variant');

describe('ReservationService.reserveOrder two lines of one variant (integration, real Postgres)', () => {
    async function seedOrder(stockOnHand: number, quantities: number[]): Promise<string> {
        await h.dataSource.getRepository(TestStockLevel).save({
            productVariantId: 'variant-1',
            stockLocationId: h.location.id,
            stockOnHand,
            stockAllocated: 0,
        });
        const order = await h.dataSource
            .getRepository(TestOrder)
            .save({ customerId: 'customer-1', customFields: { branchId: 'branch-1' } });
        for (const quantity of quantities) {
            await h.dataSource.getRepository(TestOrderLine).save({
                orderId: order.id,
                productVariantId: 'variant-1',
                productVariantEntityId: h.productVariant.id,
                quantity,
            });
        }
        return order.id;
    }

    it('reserves only what is left when lines of the same variant together exceed free stock', async () => {
        const orderId = await seedOrder(5, [3, 3]);

        const rows = await h.service.reserveOrder(mockCtx, orderId, 7, 'manual');

        expect(rows.map(r => r.quantity)).toEqual([3, 2]);
    });

    it('reserves both lines when together they fit free stock', async () => {
        const orderId = await seedOrder(6, [3, 3]);

        const rows = await h.service.reserveOrder(mockCtx, orderId, 7, 'manual');

        expect(rows.map(r => r.quantity)).toEqual([3, 3]);
    });

    // Core allocated the placed order's own line: that claim must not hide the stock from its reserve.
    it.each([5, 10])('reserves what exists although the order itself has %i allocated', async n => {
        const orderId = await seedOrder(5, [10]);
        await h.dataSource
            .getRepository(TestStockLevel)
            .update({ productVariantId: 'variant-1' }, { stockAllocated: n });
        const [line] = await h.dataSource.getRepository(TestOrderLine).find({ where: { orderId } });
        await h.dataSource.query(
            `INSERT INTO stock_movement ("productVariantId", "stockLocationId", "orderLineId", type, quantity)
             VALUES ('variant-1', $1, $2, 'ALLOCATION', $3)`,
            [h.location.id, line.id, n],
        );

        const rows = await h.service.reserveOrder(mockCtx, orderId, 7, 'manual');

        expect(rows.map(r => r.quantity)).toEqual([5]);
    });
});
