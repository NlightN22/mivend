import { describe, expect, it, vi } from 'vitest';
import type { Order } from '@vendure/core';
import { OrderErpTraceService } from '@mivend/plugin-erp-order';

import type { OrderErpStatusService } from '../../order-erp-status.service';
import { TestErpTraceEntry, mockCtx, useReserveOrderHarness } from './reserve-order.harness';
import {
    buildCancellationFixture,
    loadOrder,
    seedCancellableOrder,
} from './order-cancellation.harness';

const h = useReserveOrderHarness('order_erp_status_trace');

// The ERP cancel and its recorded trace on real Postgres: one cancelled order, one trace row that states the ERP status.
describe('OrderErpStatusService: ERP cancel and its trace (real Postgres)', () => {
    const statusOf = (f: ReturnType<typeof buildCancellationFixture>): OrderErpStatusService =>
        Reflect.get(f.writeOff, 'orderErpStatus') as OrderErpStatusService;
    const asOrder = async (id: string): Promise<Order> => (await loadOrder(h, id)) as never;
    const entries = (orderId: string): Promise<TestErpTraceEntry[]> =>
        h.dataSource
            .getRepository(TestErpTraceEntry)
            .find({ where: { orderId }, order: { id: 'ASC' } });

    it('cancels the order and records one cancelled entry with the ERP status; a redelivery changes nothing', async () => {
        const f = buildCancellationFixture(h);
        const order = await seedCancellableOrder(h);

        await statusOf(f).apply(mockCtx, await asOrder(order.id), 'CANCELLED', null, {
            posted: false,
            cancelledLines: 1,
            totalLines: 1,
        });
        await statusOf(f).apply(mockCtx, await asOrder(order.id), 'CANCELLED');

        expect((await loadOrder(h, order.id)).state).toBe('Cancelled');
        const rows = await entries(order.id);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ kind: 'cancelled', facts: { statusCode: 'CANCELLED' } });
        expect(f.cancelOrderCalls).toHaveLength(1);
    });

    it('never swallows a failed trace write: the cancel stands, the redelivery adds the entry once', async () => {
        const f = buildCancellationFixture(h);
        const order = await seedCancellableOrder(h);
        const trace = Reflect.get(statusOf(f), 'erpTrace') as OrderErpTraceService;
        vi.spyOn(trace, 'recordCancelled').mockRejectedValueOnce(new Error('trace down'));

        await expect(
            statusOf(f).apply(mockCtx, await asOrder(order.id), 'CANCELLED'),
        ).rejects.toThrow('trace down');
        expect((await loadOrder(h, order.id)).state).toBe('Cancelled');
        expect(await entries(order.id)).toHaveLength(0);

        await statusOf(f).apply(mockCtx, await asOrder(order.id), 'CANCELLED');
        expect(await entries(order.id)).toHaveLength(1);
        expect(f.cancelOrderCalls).toHaveLength(1);
    });

    it('leaves no trace when the cancel could not be applied', async () => {
        const f = buildCancellationFixture(h);
        const order = await seedCancellableOrder(h);
        const fresh = await asOrder(order.id);
        fresh.customFields = { ...fresh.customFields, uuid: null } as never;

        await statusOf(f).apply(mockCtx, fresh, 'CANCELLED');

        expect((await loadOrder(h, order.id)).state).not.toBe('Cancelled');
        expect(await entries(order.id)).toHaveLength(0);
    });

    it('writes one restored entry when the ERP moves its own cancelled order back, and none after a local cancel', async () => {
        const f = buildCancellationFixture(h);
        const byErp = await seedCancellableOrder(h);
        await statusOf(f).apply(mockCtx, await asOrder(byErp.id), 'CANCELLED');
        await statusOf(f).apply(mockCtx, await asOrder(byErp.id), 'SHIPPING');
        await statusOf(f).apply(mockCtx, await asOrder(byErp.id), 'SHIPPING');
        expect((await entries(byErp.id)).map(e => e.kind)).toEqual(['cancelled', 'restored']);
        expect((await loadOrder(h, byErp.id)).state).toBe('Cancelled');

        const local = await seedCancellableOrder(h, {}, 'Cancelled');
        await statusOf(f).apply(mockCtx, await asOrder(local.id), 'SHIPPING');
        expect(await entries(local.id)).toHaveLength(0);
    });
});
