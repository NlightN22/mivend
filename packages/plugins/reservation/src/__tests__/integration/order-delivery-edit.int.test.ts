import { beforeEach, describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { PartnerSiteService } from '@mivend/plugin-counterparty';

import { OrderDeliveryEditService } from '../../order-delivery-edit.service';
import { OrderLineEditGuard } from '../../order-line-edit.guard';
import { ReservationSettings } from '../../reservation-settings';
import { SoftReservationService } from '../../soft-reservation.service';
import {
    mockCtx,
    TestOrder,
    TestOrderLine,
    TestReservation,
    TestStockLevel,
    useReserveOrderHarness,
} from './reserve-order.harness';
import {
    deliveryExtras,
    TestPartnerLink,
    TestPartnerSiteLink,
    TestShippingLine,
    TestShippingMethod,
    TestTermRequest,
} from './order-delivery-edit.harness';

const h = useReserveOrderHarness('order_delivery_edit', deliveryExtras);

// The order's counterparty is 5 with site 9; 6 is a sibling under the same partner (site 10), 7 belongs to another partner (site 11).
const SIBLING = 6;

function softService(): SoftReservationService {
    return new SoftReservationService(
        h.connection,
        { findBranchStockLocationIds: async () => [String(h.location.id)] } as never,
        { getForCustomer: async () => ({ erpId: 'counterparty-x' }) } as never,
        { resolveOrderContract: async () => ({ erpId: 'contract-x' }) } as never,
        { requiredMultiple: async () => 1 } as never,
        new ReservationSettings({}),
    );
}

function deliveryService(published: string[] = []): OrderDeliveryEditService {
    const qb = { alias: 'o', andWhere: () => qb, getOne: async () => ({}) };
    return new OrderDeliveryEditService(
        h.connection,
        { buildVisibleOrdersQuery: async () => qb } as never,
        new OrderLineEditGuard(
            { dictionary: async () => ({ get: () => null }) } as never,
            h.service,
            { get: () => ({ submissionState: async () => 'none' }) } as never,
            softService(),
        ),
        { createHistoryEntryForOrder: async () => undefined } as never,
        new PartnerSiteService(h.connection, { findOneVisible: async () => ({}) } as never),
        { getForCustomer: async () => ({ id: 5 }) } as never,
        { publish: (e: object) => published.push(e.constructor.name) } as never,
        { run: async () => undefined } as never,
    );
}
type PlacedOrderWithReservationResult = Promise<{
    order: { customerId: string; customFields: { branchId: string } } & TestOrder;
    shippingLine: { orderId: string; shippingMethodId: string } & TestShippingLine;
    freight: { code: string } & TestShippingMethod;
    pickup: { code: string } & TestShippingMethod;
}>;

async function placedOrderWithReservation(reserve = true): PlacedOrderWithReservationResult {
    const [freight, pickup] = await h.dataSource
        .getRepository(TestShippingMethod)
        .save([{ code: 'freight-delivery' }, { code: 'pickup' }]);
    await h.dataSource.getRepository(TestStockLevel).save({
        productVariantId: 'variant-d1',
        stockLocationId: h.location.id,
        stockOnHand: 100,
        stockAllocated: 0,
    });
    const order = await h.dataSource
        .getRepository(TestOrder)
        .save({ customerId: 'customer-1', customFields: { branchId: 'branch-1' } });
    await h.dataSource.getRepository(TestOrderLine).save({
        orderId: order.id,
        productVariantId: 'variant-d1',
        productVariantEntityId: h.productVariant.id,
        quantity: 5,
    });
    const shippingLine = await h.dataSource
        .getRepository(TestShippingLine)
        .save({ orderId: order.id, shippingMethodId: pickup.id });
    if (reserve) {
        await h.service.reserveOrder(mockCtx as RequestContext, order.id, 7, 'manual');
    }
    return { order, shippingLine, freight, pickup };
}

const reservationStatuses = async (orderId: string): Promise<string[]> =>
    (await h.dataSource.getRepository(TestReservation).find({ where: { orderId } })).map(
        r => r.status,
    );

beforeEach(async () => {
    await h.dataSource.query(
        'TRUNCATE TABLE reservation_test_shipping_line, reservation_test_shipping_method, ' +
            'reservation_test_term_request, contact_person, trading_point, partner_counterparty, ' +
            'partner_site, counterparty RESTART IDENTITY CASCADE',
    );
    await h.dataSource.query(`
        INSERT INTO counterparty (id, "shortName", "isActive") VALUES (5, 'cp-5', true), (6, 'cp-6', true), (7, 'cp-7', true);
        INSERT INTO partner_counterparty ("partnerId", "counterpartyId") VALUES (1, 5), (1, 6), (2, 7);
        INSERT INTO trading_point (id, "counterpartyId", name, address) VALUES
            (9, 5, 'North Depot', 'North Ave 42'), (10, 6, 'Sibling Depot', 'South Ave 1'),
            (11, 7, 'Stranger Depot', 'East Ave 2');
    `);
});

describe('OrderDeliveryEditService (integration, real Postgres)', () => {
    it('setOrderDelivery releases the active reservation, switches the method and the point', async () => {
        const { order, shippingLine, freight } = await placedOrderWithReservation();
        expect(await reservationStatuses(order.id)).toEqual(['active']);
        const published: string[] = [];

        await deliveryService(published).setDelivery(mockCtx, order.id, 'COURIER', '9');

        expect(await reservationStatuses(order.id)).toEqual(['released']);
        const line = await h.dataSource
            .getRepository(TestShippingLine)
            .findOneByOrFail({ id: shippingLine.id });
        expect(line.shippingMethodId).toBe(freight.id);
        const stored = await h.dataSource
            .getRepository(TestOrder)
            .findOneByOrFail({ id: order.id });
        expect(stored.customFields.tradingPointId).toBe('9');
        expect(stored.customFields.deliveryAddress).toBe('North Ave 42');
        expect(published).toContain('OrderDeliveryEditedEvent');
    });

    it('switching to pickup also releases the reservation', async () => {
        const { order, shippingLine, pickup } = await placedOrderWithReservation();

        await deliveryService().setDelivery(mockCtx, order.id, 'PICKUP', null);

        expect(await reservationStatuses(order.id)).toEqual(['released']);
        const line = await h.dataSource
            .getRepository(TestShippingLine)
            .findOneByOrFail({ id: shippingLine.id });
        expect(line.shippingMethodId).toBe(pickup.id);
    });

    it('accepts a site of a sibling counterparty of the partner and a directly linked site, and refuses the rest', async () => {
        const { order } = await placedOrderWithReservation(false);
        const set = (id: string): Promise<void> =>
            deliveryService().setDelivery(mockCtx, order.id, 'COURIER', id);
        await set('10');
        const stored = await h.dataSource
            .getRepository(TestOrder)
            .findOneByOrFail({ id: order.id });
        expect(stored.customFields.tradingPointId).toBe('10');
        await expect(set('11')).rejects.toThrow("not a site of the order's partner");
        await h.dataSource.getRepository(TestPartnerSiteLink).save({ partnerId: 1, siteId: 11 });
        await set('11');
        await h.dataSource
            .getRepository(TestPartnerSiteLink)
            .update({ siteId: 11 }, { validTo: '2021-01-01' });
        await expect(set('11')).rejects.toThrow("not a site of the order's partner");
        await h.dataSource
            .getRepository(TestPartnerLink)
            .update({ counterpartyId: SIBLING }, { validTo: '2021-01-01' });
        await expect(set('10')).rejects.toThrow("not a site of the order's partner");
        await h.dataSource
            .getRepository(TestPartnerLink)
            .update({ counterpartyId: SIBLING }, { validTo: null });
        await h.dataSource.query('UPDATE counterparty SET "isActive" = false WHERE id = $1', [
            SIBLING,
        ]);
        await expect(set('10')).rejects.toThrow("not a site of the order's partner");
    });

    type Wait = 'approval' | 'term';

    async function waitingOrder(wait: Wait, hoursLeft: number): Promise<{ id: string; end: Date }> {
        const { order } = await placedOrderWithReservation(false);
        if (wait === 'approval') {
            await h.dataSource
                .getRepository(TestOrder)
                .update(order.id, { customFields: { approvalState: 'AWAITING_APPROVAL' } });
        } else {
            await h.dataSource
                .getRepository(TestTermRequest)
                .save({ orderId: order.id, status: 'submitted' });
        }
        const end = new Date(Date.now() + hoursLeft * 3_600_000);
        await softService().softReserveOrder(mockCtx, order.id, end);
        return { id: order.id, end };
    }

    const softRows = (orderId: string): Promise<TestReservation[]> =>
        h.dataSource.getRepository(TestReservation).find({ where: { orderId, status: 'soft' } });

    it.each(['approval', 'term'] as const)(
        'a delivery edit in the %s wait retakes the soft hold with the same end',
        async wait => {
            const { id, end } = await waitingOrder(wait, 20);

            await deliveryService().setDelivery(mockCtx, id, 'COURIER', '9');

            expect((await softRows(id)).map(r => [r.quantity, r.expiresAt])).toEqual([[5, end]]);
        },
    );

    it.each(['approval', 'term'] as const)(
        'a delivery edit in the %s wait does not revive an ended hold',
        async wait => {
            const { id } = await waitingOrder(wait, -1);

            await deliveryService().setDelivery(mockCtx, id, 'COURIER', '9');

            expect(await softRows(id)).toEqual([]);
        },
    );

    it('a renewed hold starts again; clearing the approval drops it unless a term waits', async () => {
        const approval = await waitingOrder('approval', 1);
        await softService().renewHold(mockCtx, approval.id);
        const [renewed] = await softRows(approval.id);
        expect(renewed!.expiresAt.getTime() - renewed!.reservedAt.getTime()).toBe(4 * 86_400_000);

        await softService().releaseUnlessTermWaits(mockCtx, approval.id);
        expect(await softRows(approval.id)).toEqual([]);

        await h.dataSource
            .getRepository(TestTermRequest)
            .save({ orderId: approval.id, status: 'submitted' });
        await softService().softReserveOrder(mockCtx, approval.id);
        await softService().releaseUnlessTermWaits(mockCtx, approval.id);
        expect(await softRows(approval.id)).toHaveLength(1);
    });
});
