import { beforeEach, describe, expect, it } from 'vitest';
import type { Order, RequestContext } from '@vendure/core';

import { ReservationAvailabilityService } from '../../reservation-availability.service';
import { SecuredStockService } from '../../secured-stock.service';
import { secureLines } from '../../secured-quantity';
import { ShortReservationRepricer } from '../../short-reservation-repricer';
import {
    mockCtx,
    TestOrder,
    TestOrderLine,
    TestPayment,
    TestReservation,
    TestStockLevel,
    useReserveOrderHarness,
} from './reserve-order.harness';

// Real Postgres: reserveOrder and the repricer in one transaction. Vendure's price adjustment is stood in by
// a 10% discount from 5 secured units, fed by the real secured-quantity read.
const PRICE = 100;
const totals = new Map<string, number>();
const history: unknown[] = [];
const checks: string[] = [];
let failHook = false;

const h = useReserveOrderHarness('short_reservation_reprice', {
    entities: [],
    entityMap: {},
    repricer: harness => repricerFor(harness),
});

function repricerFor(harness: typeof h): ShortReservationRepricer {
    const availability = new ReservationAvailabilityService(harness.connection, {} as never);
    availability.findBranchStockLocationIds = async () => [String(harness.location.id)];
    const stock = new SecuredStockService(
        harness.connection,
        availability,
        { servicingBranchOf: async () => 'b-1' } as never,
        { get: () => ({ organizationCaps: async () => new Map() }) } as never,
    );
    const priceOf = async (ctx: RequestContext, order: Order): Promise<number> => {
        const lines = order.lines.map(l => ({
            lineId: String(l.id),
            variantId: String(l.productVariantId),
            quantity: l.quantity,
        }));
        const snapshot = await stock.snapshot(
            ctx,
            order,
            lines.map(l => l.variantId),
        );
        const counted = secureLines(snapshot, lines).reduce((sum, n) => sum + n, 0);
        const ordered = lines.reduce((sum, l) => sum + l.quantity, 0);
        return ordered * (counted >= 5 ? PRICE * 0.9 : PRICE);
    };
    const orders = {
        findOne: async (ctx: RequestContext, id: string) => {
            const order = await harness.connection
                .getRepository(ctx, { name: 'Order' } as never)
                .findOne({ where: { id }, relations: ['lines'] });
            return Object.assign(order as object, { totalWithTax: totals.get(String(id)) });
        },
        applyPriceAdjustments: async (ctx: RequestContext, order: Order) => ({
            totalWithTax: await priceOf(ctx, order),
        }),
    };
    const repricer = new ShortReservationRepricer(
        orders as never,
        {
            createHistoryEntryForOrder: async (entry: { data: unknown }) => {
                history.push(entry.data);
            },
        } as never,
        {
            publish: async (event: unknown) => {
                harness.published.push(event);
            },
        } as never,
        { get: () => ({ submissionState: async () => 'none' }) } as never,
        {
            run: async (_c: unknown, _id: string, stage: string) => {
                checks.push(stage);
            },
        } as never,
    );
    repricer.onRepriced(async () => {
        if (failHook) throw new Error('trace down');
    });
    return repricer;
}

async function orderOf(onHand: number): Promise<string> {
    await h.dataSource.getRepository(TestStockLevel).save({
        productVariantId: String(h.productVariant.id),
        stockLocationId: String(h.location.id),
        stockOnHand: onHand,
    });
    const order = await h.dataSource
        .getRepository(TestOrder)
        .save({ customerId: 'c-1', customFields: { branchId: 'b-1' } });
    await h.dataSource.getRepository(TestOrderLine).save({
        orderId: order.id,
        productVariantId: String(h.productVariant.id),
        productVariantEntityId: String(h.productVariant.id),
        quantity: 10,
    });
    // Priced at placement, while everything was in stock.
    totals.set(String(order.id), 10 * PRICE * 0.9);
    return String(order.id);
}

beforeEach(() => {
    totals.clear();
    history.length = 0;
    checks.length = 0;
    failHook = false;
});

describe('reprice on a short reservation (real Postgres)', () => {
    it('counts the rows just reserved, records the new total and rechecks the order', async () => {
        const orderId = await orderOf(4);

        await h.service.reserveOrder(mockCtx, orderId, 3, 'manual');

        expect(history).toEqual([
            {
                reason: 'reservation-shortage',
                previousTotalWithTax: 900,
                totalWithTax: 1000,
            },
        ]);
        expect(checks).toEqual(['on-edit']);
    });

    it('leaves the price of a fully reserved order', async () => {
        const orderId = await orderOf(20);

        await h.service.reserveOrder(mockCtx, orderId, 3, 'manual');

        expect(history).toEqual([]);
        expect(checks).toEqual([]);
    });

    it('takes no reservation when what hangs on the reprice fails', async () => {
        const orderId = await orderOf(4);
        failHook = true;

        await expect(h.service.reserveOrder(mockCtx, orderId, 3, 'manual')).rejects.toThrow(
            'trace down',
        );

        expect(await h.dataSource.getRepository(TestReservation).count()).toBe(0);
        const order = await h.dataSource.getRepository(TestOrder).findOneByOrFail({ id: orderId });
        expect(order.customFields.reservationState).not.toBe('RESERVED');
        expect(history).toEqual([]);
        expect(h.published).toEqual([]);
    });

    it('keeps the discount when a later reservation is short (#514)', async () => {
        const orderId = await orderOf(20);
        await h.service.reserveOrder(mockCtx, orderId, 3, 'manual');
        await h.service.releaseReservations(mockCtx, orderId);
        await h.dataSource.query(
            `UPDATE reservation_test_order SET "customFieldsReservationstate" = 'EXPIRED' WHERE id = $1`,
            [orderId],
        );
        await h.dataSource.query(`UPDATE reservation_test_stock_level SET "stockOnHand" = 4`);
        history.length = 0;

        const rows = await h.service.reserveOrder(mockCtx, orderId, 3, 'manual');

        expect(rows.map(r => r.quantity)).toEqual([4]);
        expect(history).toEqual([]);
    });

    it('still reprices when the order only had a soft hold before', async () => {
        const orderId = await orderOf(4);
        const [line] = await h.dataSource.getRepository(TestOrderLine).findBy({ orderId });
        await h.dataSource.getRepository(TestReservation).save({
            orderId,
            orderLineId: String(line.id),
            productVariantId: String(h.productVariant.id),
            stockLocationId: String(h.location.id),
            quantity: 4,
            status: 'released',
            creationMethod: 'soft-hold',
            reservedAt: new Date(),
            expiresAt: new Date(),
            erpOperationId: 'soft-1',
        });

        await h.service.reserveOrder(mockCtx, orderId, 3, 'manual');

        expect(history).toEqual([expect.objectContaining({ totalWithTax: 1000 })]);
    });

    it('reprices an order already paid before its first reservation (#514)', async () => {
        const orderId = await orderOf(4);
        await h.dataSource
            .getRepository(TestPayment)
            .save({ orderId, state: 'Settled', metadata: null });

        await h.service.reserveOrder(mockCtx, orderId, 3, 'manual');

        expect(history).toEqual([expect.objectContaining({ totalWithTax: 1000 })]);
    });

    it('reprices once when two first reservations of the order race', async () => {
        const orderId = await orderOf(4);

        await Promise.all([
            h.service.reserveOrder(mockCtx, orderId, 3, 'manual'),
            h.service.reserveOrder(mockCtx, orderId, 3, 'manual'),
        ]);

        expect(history).toHaveLength(1);
        expect(await h.dataSource.getRepository(TestReservation).count()).toBe(1);
    });
});
