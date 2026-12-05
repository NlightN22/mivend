import { beforeAll, describe, expect, it } from 'vitest';

import { ReservationExpiryService } from '../../reservation-expiry.service';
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

const h = useReserveOrderHarness('soft_reservation');

beforeAll(async () => {
    await h.dataSource.query(
        'CREATE TABLE reservation_term_request ("orderId" varchar, kind varchar, status varchar)',
    );
});

function softService(minutes = 60): SoftReservationService {
    return new SoftReservationService(
        h.connection,
        { findBranchStockLocationIds: async () => [String(h.location.id)] } as never,
        { getForCustomer: async () => ({ erpId: 'counterparty-x' }) } as never,
        { resolveOrderContract: async () => ({ erpId: 'contract-x' }) } as never,
        { requiredMultiple: async () => 1 } as never,
        new ReservationSettings({ softReservationMinutes: minutes }),
    );
}

async function stock(variant: string, onHand: number): Promise<void> {
    await h.dataSource.getRepository(TestStockLevel).save({
        productVariantId: variant,
        stockLocationId: h.location.id,
        stockOnHand: onHand,
        stockAllocated: 0,
    });
}

async function order(variant: string, quantity: number): Promise<TestOrder> {
    const saved = await h.dataSource
        .getRepository(TestOrder)
        .save({ customerId: 'customer-1', customFields: { branchId: 'branch-1' } });
    await h.dataSource.getRepository(TestOrderLine).save({
        orderId: saved.id,
        productVariantId: variant,
        productVariantEntityId: h.productVariant.id,
        quantity,
    });
    return saved;
}

const rowsOf = (orderId: string, status?: string): Promise<TestReservation[]> =>
    h.dataSource
        .getRepository(TestReservation)
        .find({ where: { orderId, ...(status && { status }) } });

describe('soft reservation (integration, real Postgres)', () => {
    it('holds the free stock internally: soft rows, no state change, no event', async () => {
        await stock('v-soft-1', 5);
        const a = await order('v-soft-1', 3);

        expect(await softService().softReserveOrder(mockCtx, a.id)).toBe(1);

        const rows = await rowsOf(a.id);
        expect(rows.map(r => [r.status, r.quantity, r.creationMethod])).toEqual([
            ['soft', 3, 'soft-hold'],
        ]);
        expect(rows[0]!.expiresAt.getTime() - rows[0]!.reservedAt.getTime()).toBe(60 * 60 * 1000);
        expect(h.published).toHaveLength(0);
        const stored = await h.dataSource.getRepository(TestOrder).findOneByOrFail({ id: a.id });
        expect(stored.customFields.reservationState).toBeNull();
    });

    it('by default lives 4 days: the sweep keeps it until then and expires it after', async () => {
        await stock('v-soft-ttl', 5);
        const a = await order('v-soft-ttl', 1);
        const svc = softService(new ReservationSettings({}).softReservationMinutes());
        await svc.softReserveOrder(mockCtx, a.id);
        const [row] = await rowsOf(a.id);
        const fourDays = 4 * 86_400_000;
        expect(row!.expiresAt.getTime() - row!.reservedAt.getTime()).toBe(fourDays);

        await svc.expireDueSoft(mockCtx, new Date(row!.expiresAt.getTime() - 60_000));
        expect((await rowsOf(a.id)).map(r => r.status)).toEqual(['soft']);

        await svc.expireDueSoft(mockCtx, new Date(row!.expiresAt.getTime() + 1000));
        expect((await rowsOf(a.id)).map(r => r.status)).toEqual(['expired']);
    });

    it('is a no-op for an order that already holds rows, and holds only what is free', async () => {
        await stock('v-soft-2', 2);
        const a = await order('v-soft-2', 5);
        const svc = softService();
        await svc.softReserveOrder(mockCtx, a.id);
        expect(await svc.softReserveOrder(mockCtx, a.id)).toBe(0);
        expect((await rowsOf(a.id)).map(r => r.quantity)).toEqual([2]);
    });

    it('another order cannot buy the held stock: it gets only what is left', async () => {
        await stock('v-soft-3', 5);
        const a = await order('v-soft-3', 4);
        const b = await order('v-soft-3', 4);
        await softService().softReserveOrder(mockCtx, a.id);

        await h.service.reserveOrder(mockCtx, b.id, 7, 'manual');

        expect((await rowsOf(b.id, 'active')).map(r => r.quantity)).toEqual([1]);
    });

    it('two orders soft-holding the same stock never hold more than is free', async () => {
        await stock('v-soft-4', 5);
        const a = await order('v-soft-4', 3);
        const b = await order('v-soft-4', 3);
        const svc = softService();

        await Promise.all([
            svc.softReserveOrder(mockCtx, a.id),
            svc.softReserveOrder(mockCtx, b.id),
        ]);

        const all = await h.dataSource
            .getRepository(TestReservation)
            .find({ where: { status: 'soft' } });
        expect(all.reduce((sum, r) => sum + r.quantity, 0)).toBe(5);
    });

    it('turns into a real reserve on approval without counting twice', async () => {
        await stock('v-soft-5', 5);
        const a = await order('v-soft-5', 5);
        await softService().softReserveOrder(mockCtx, a.id);

        const saved = await h.service.reserveOrder(mockCtx, a.id, 7, 'external-approval');

        expect(saved.map(r => [r.status, r.quantity])).toEqual([['active', 5]]);
        expect(await rowsOf(a.id, 'soft')).toHaveLength(0);
        expect((await rowsOf(a.id, 'released')).map(r => r.quantity)).toEqual([5]);
        expect(h.published.length).toBeGreaterThan(0);
    });

    it('releaseSoftReservations flips only soft rows and publishes nothing', async () => {
        await stock('v-soft-6', 5);
        const a = await order('v-soft-6', 2);
        const svc = softService();
        await svc.softReserveOrder(mockCtx, a.id);

        expect(await svc.releaseSoftReservations(mockCtx, a.id)).toBe(1);

        expect((await rowsOf(a.id)).map(r => r.status)).toEqual(['released']);
        expect(h.published).toHaveLength(0);
    });

    it('releaseReservations (cancel path) also drops a soft hold', async () => {
        await stock('v-soft-7', 5);
        const a = await order('v-soft-7', 2);
        await softService().softReserveOrder(mockCtx, a.id);

        expect(await h.service.releaseReservations(mockCtx, a.id)).toBe(0);

        expect((await rowsOf(a.id)).map(r => r.status)).toEqual(['released']);
    });

    it('a soft row is never an existing active reservation', async () => {
        await stock('v-soft-8', 5);
        const a = await order('v-soft-8', 2);
        await softService().softReserveOrder(mockCtx, a.id);

        const saved = await h.service.reserveOrder(mockCtx, a.id, 7, 'manual');

        expect(saved.every(r => r.status === 'active')).toBe(true);
    });

    it('expiry sweep flips only due soft rows and leaves active and future soft rows alone', async () => {
        await stock('v-soft-9', 20);
        const due = await order('v-soft-9', 1);
        const later = await order('v-soft-9', 2);
        const real = await order('v-soft-9', 3);
        const svc = softService();
        await svc.softReserveOrder(mockCtx, due.id);
        await svc.softReserveOrder(mockCtx, later.id);
        await h.service.reserveOrder(mockCtx, real.id, 7, 'manual');
        await h.dataSource
            .getRepository(TestReservation)
            .update({ orderId: due.id }, { expiresAt: new Date(Date.now() - 1000) });
        await h.dataSource
            .getRepository(TestReservation)
            .update({ orderId: real.id }, { expiresAt: new Date(Date.now() - 1000) });

        expect(await svc.expireDueSoft(mockCtx)).toBe(1);

        expect((await rowsOf(due.id)).map(r => r.status)).toEqual(['expired']);
        expect((await rowsOf(later.id)).map(r => r.status)).toEqual(['soft']);
        expect((await rowsOf(real.id)).map(r => r.status)).toEqual(['active']);
    });

    it('the expiry service runs the soft sweep with its own sweep', async () => {
        const calls: unknown[] = [];
        const expiry = new ReservationExpiryService(
            h.connection,
            { create: async () => mockCtx } as never,
            {} as never,
            {} as never,
            { releaseDue: async () => 0 } as never,
            { expireDueSoft: async (c: unknown) => calls.push(c) } as never,
            new ReservationSettings({}),
            { ordersWithManager: async () => new Set<string>() } as never,
        );
        await expiry.expireDueReservations();
        expect(calls).toHaveLength(1);
    });

    it('concurrent softReserveOrder and reserveOrder on one order leave one consistent hold', async () => {
        await stock('v-soft-10', 10);
        const a = await order('v-soft-10', 4);

        const results = await Promise.allSettled([
            softService().softReserveOrder(mockCtx, a.id),
            h.service.reserveOrder(mockCtx, a.id, 7, 'external-approval'),
        ]);

        expect(results.every(r => r.status === 'fulfilled')).toBe(true);
        const rows = await rowsOf(a.id);
        const live = rows.filter(r => r.status === 'active' || r.status === 'soft');
        expect(live.reduce((sum, r) => sum + r.quantity, 0)).toBe(4);
        expect(rows.filter(r => r.status === 'active')).toHaveLength(1);
    });
});
