import { beforeEach, describe, expect, it } from 'vitest';
import { PartnerSiteService } from '@mivend/plugin-counterparty';
import { freightPointGuard, FOREIGN_POINT_MESSAGE } from '@mivend/plugin-erp-order';

import { mockCtx, TestOrder, useReserveOrderHarness } from './reserve-order.harness';
import { deliveryExtras, TestTradingPointRow } from './order-delivery-edit.harness';

const h = useReserveOrderHarness('freight_point_guard', deliveryExtras);

// The order client is counterparty 5 (site 9); 6 is a sibling under the same partner (site 10), 7 is another partner's (site 11).
const guardFor = (): void => {
    const connection = {
        getRepository: (ctx: unknown, entity: { name: string }) =>
            entity.name === 'ShippingLine'
                ? { find: async () => [{ shippingMethod: { code: 'freight-delivery' } }] }
                : h.connection.getRepository(ctx as never, entity as never),
    };
    const sites = new PartnerSiteService(h.connection, {
        findOneVisible: async () => ({}),
    } as never);
    const byName: Record<string, unknown> = {
        TransactionalConnection: connection,
        TradingPointService: {
            findById: (_c: unknown, id: string) =>
                h.dataSource.getRepository(TestTradingPointRow).findOneBy({ id: Number(id) }),
        },
        CounterpartyService: { getForCustomer: async () => ({ id: 5 }) },
        PartnerSiteService: sites,
    };
    freightPointGuard.init?.({ get: (token: { name: string }) => byName[token.name] } as never);
};

async function orderOnPoint(pointId: number): Promise<TestOrder> {
    return h.dataSource.getRepository(TestOrder).save({
        customerId: 'customer-1',
        customFields: { branchId: 'branch-1', tradingPointId: String(pointId) },
    });
}

const shopCtx = { ...mockCtx, apiType: 'shop' } as typeof mockCtx;
// A staff member without scope on the sibling counterparty: the staff visibility filter would drop its site.
const adminCtx = { ...mockCtx, apiType: 'admin' } as typeof mockCtx;
const CTXS = [
    ['shop', shopCtx],
    ['admin without scope on the sibling', adminCtx],
] as const;

const run = (
    order: TestOrder,
    from: string,
    to: string,
    ctx: typeof mockCtx = shopCtx,
): Promise<unknown> =>
    Promise.resolve(
        freightPointGuard.onTransitionStart?.(
            from as never,
            to as never,
            {
                ctx,
                order,
            } as never,
        ),
    );

beforeEach(async () => {
    await h.dataSource.query(
        'TRUNCATE TABLE contact_person, trading_point, partner_counterparty, partner_site, counterparty RESTART IDENTITY CASCADE',
    );
    await h.dataSource.query(`
        INSERT INTO counterparty (id, "shortName", "isActive") VALUES (5, 'cp-5', true), (6, 'cp-6', true), (7, 'cp-7', true);
        INSERT INTO partner_counterparty ("partnerId", "counterpartyId") VALUES (1, 5), (1, 6), (2, 7);
        INSERT INTO trading_point (id, "counterpartyId", name, address) VALUES
            (9, 5, 'North Depot', 'North Ave 42'), (10, 6, 'Sibling Depot', 'South Ave 1'),
            (11, 7, 'Stranger Depot', 'East Ave 2');
    `);
    guardFor();
});

describe.each(CTXS)('freightPointGuard (integration, real Postgres), %s ctx', (_name, ctx) => {
    it('lets the order be placed and paid on its own site and on a site of its partner', async () => {
        for (const pointId of [9, 10]) {
            const order = await orderOnPoint(pointId);
            expect(await run(order, 'AddingItems', 'ArrangingPayment', ctx)).toBeUndefined();
            expect(await run(order, 'ArrangingPayment', 'PaymentAuthorized', ctx)).toBeUndefined();
            expect(await run(order, 'ArrangingPayment', 'PaymentSettled', ctx)).toBeUndefined();
        }
    });

    it('refuses a site of another partner at placement and on payment', async () => {
        const order = await orderOnPoint(11);
        expect(await run(order, 'AddingItems', 'ArrangingPayment', ctx)).toBe(
            FOREIGN_POINT_MESSAGE,
        );
        expect(await run(order, 'ArrangingPayment', 'PaymentAuthorized', ctx)).toBe(
            FOREIGN_POINT_MESSAGE,
        );
    });

    it('refuses the sibling site once the counterparty has left the partner', async () => {
        await h.dataSource.query(
            `UPDATE partner_counterparty SET "validTo" = '2020-01-01' WHERE "counterpartyId" = 6`,
        );
        const order = await orderOnPoint(10);
        expect(await run(order, 'ArrangingPayment', 'PaymentAuthorized', ctx)).toBe(
            FOREIGN_POINT_MESSAGE,
        );
    });

    it('refuses an inactive sibling site', async () => {
        await h.dataSource.query(`UPDATE trading_point SET "isActive" = false WHERE id = 10`);
        const order = await orderOnPoint(10);
        expect(await run(order, 'ArrangingPayment', 'PaymentAuthorized', ctx)).toBe(
            FOREIGN_POINT_MESSAGE,
        );
    });
});
