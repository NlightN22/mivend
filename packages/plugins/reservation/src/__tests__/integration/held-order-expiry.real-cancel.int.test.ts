import { beforeAll, describe, expect, it } from 'vitest';

import { HeldOrderExpiryService } from '../../held-order-expiry.service';
import { termsStub } from './held-order-terms.stub';
import { OrderNotEligibleError } from '../../reservation-errors';
import {
    TestOrder,
    TestOrderLine,
    TestStockLevel,
    mockCtx,
    useReserveOrderHarness,
} from './reserve-order.harness';
import {
    activeReservations,
    buildCancellationFixture,
    loadOrder,
} from './order-cancellation.harness';
import type { ReserveOrderHarness } from './reserve-order.harness';
import type { TransactionalConnection } from '@vendure/core';

const h = useReserveOrderHarness('held_order_expiry_real');

// The harness tables are reservation_test_*; views give the sweep SQL the production names to read.
beforeAll(async () => {
    await h.dataSource.query(`
        ALTER TABLE reservation_test_order
            ADD COLUMN IF NOT EXISTS "orderPlacedAt" timestamp,
            ADD COLUMN IF NOT EXISTS "customFieldsApprovalstate" varchar,
            ADD COLUMN IF NOT EXISTS "customFieldsIsexternal" boolean`);
    await h.dataSource.query(
        'CREATE OR REPLACE VIEW "order" AS SELECT * FROM reservation_test_order',
    );
    await h.dataSource.query(
        'CREATE OR REPLACE VIEW reservation AS SELECT * FROM reservation_test_reservation',
    );
    await h.dataSource.query(
        'CREATE TABLE IF NOT EXISTS reservation_term_request ("orderId" varchar, status varchar)',
    );
    await h.dataSource.query(
        'CREATE OR REPLACE VIEW payment AS SELECT id, state, "orderId"::uuid AS "orderId" FROM reservation_test_payment',
    );
});

// The harness routes raw SQL mentioning the ERP id column to a lookup stub; the sweep needs it verbatim.
function rawPassThrough(base: TransactionalConnection): TransactionalConnection {
    return {
        withTransaction: (ctx: never, work: never) => base.withTransaction(ctx, work),
        getRepository: (
            ctx: { __manager?: ReserveOrderHarness['dataSource']['manager'] },
            entity: unknown,
        ) =>
            typeof entity === 'string'
                ? {
                      query: (sql: string, p?: unknown[]) =>
                          (ctx.__manager ?? h.dataSource.manager).query(sql, p),
                  }
                : base.getRepository(ctx as never, entity as never),
    } as unknown as TransactionalConnection;
}

const seedHeld = async (daysAgo: number): Promise<string> => {
    const order = await h.dataSource.getRepository(TestOrder).save({
        state: 'ArrangingPayment',
        customFields: { uuid: crypto.randomUUID(), reservationState: 'AWAITING_CONFIRMATION' },
    });
    await h.dataSource.query(
        `UPDATE reservation_test_order SET "orderPlacedAt" = now() - make_interval(days => $2) WHERE id = $1`,
        [order.id, daysAgo],
    );
    return order.id;
};

const build = (): {
    service: HeldOrderExpiryService;
    f: ReturnType<typeof buildCancellationFixture>;
} => {
    const f = buildCancellationFixture({ ...h, connection: rawPassThrough(h.connection) });
    const service = new HeldOrderExpiryService(
        rawPassThrough(h.connection),
        { create: async () => mockCtx } as never,
        f.service,
        termsStub(async id => {
            const [row] = await h.dataSource.query(
                'SELECT "orderPlacedAt" AS "at" FROM reservation_test_order WHERE id = $1',
                [id],
            );
            return row?.at ? new Date(row.at) : null;
        }) as never,
    );
    return { service, f };
};

describe('held order expiry with the real OrderCancellationService (real Postgres)', () => {
    it('cancels a held order locally with the held reason, notifies staff, sends no ERP request, and is idempotent', async () => {
        const { service, f } = build();
        const id = await seedHeld(5);

        expect(await service.expireDue()).toEqual({ cancelled: 1, refused: 0 });
        expect(await service.expireDue()).toEqual({ cancelled: 0, refused: 0 });

        const order = await loadOrder(h, id);
        expect(order.state).toBe('Cancelled');
        expect(order.customFields.cancelReason).toBe('held-order-expired');
        expect(f.port.requestCalls).toBe(0);
        expect(f.cancelOrderCalls).toEqual([id]);
        expect(f.notifications.map(n => n.title)).toContain('Order cancelled');
    });

    it('leaves an order registered in the ERP alone', async () => {
        const { service, f } = build();
        const id = await seedHeld(5);
        await h.dataSource.query(
            `UPDATE reservation_test_order SET "customFieldsErporderid" = 'erp-1' WHERE id = $1`,
            [id],
        );

        expect((await service.expireDue()).cancelled).toBe(0);

        expect((await loadOrder(h, id)).state).toBe('ArrangingPayment');
        expect(f.port.requestCalls).toBe(0);
    });

    it('a manager confirmation racing the sweep leaves a consistent order, never cancelled with a reserve', async () => {
        const { service } = build();
        const id = await seedHeld(5);
        // Complete order data, so a confirmation that wins the race really reserves.
        await h.dataSource.query(
            `UPDATE reservation_test_order SET "customerId" = 'customer-1', "customFieldsBranchid" = 'branch-1' WHERE id = $1`,
            [id],
        );
        await h.dataSource.getRepository(TestStockLevel).save({
            productVariantId: 'variant-1',
            stockLocationId: h.location.id,
            stockOnHand: 50,
            stockAllocated: 0,
        });
        await h.dataSource.getRepository(TestOrderLine).save({
            orderId: id,
            productVariantId: 'variant-1',
            productVariantEntityId: h.productVariant.id,
            quantity: 2,
        });

        const confirm = async (): Promise<void> => {
            await new Promise(resolve => setTimeout(resolve, 20));
            try {
                await h.service.reserveOrder(mockCtx, id, 7, 'manual');
            } catch (error) {
                expect(error).toBeInstanceOf(OrderNotEligibleError);
            }
        };
        await Promise.all([service.expireDue(), confirm()]);

        const order = await loadOrder(h, id);
        if (order.state === 'Cancelled') expect(await activeReservations(h, id)).toBe(0);
        else {
            expect(order.customFields.reservationState).toBe('RESERVED');
            expect(await activeReservations(h, id)).toBeGreaterThan(0);
        }
    });
});
