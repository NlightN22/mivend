import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Injector, Order, RequestContext } from '@vendure/core';
import { TransactionalConnection } from '@vendure/core';
import { CheckPolicyService } from '@mivend/plugin-checks';
import { dropTestSchema } from 'shared';

import { PartnerBlockService } from '../../risk/partner-block.service';
import {
    PARTNER_BLOCKED_ERROR_CODE,
    PartnerBlockedOrderInterceptor,
    partnerBlockedOrderProcess,
} from '../../risk/partner-blocked-order';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the order guard refuses while any block of the buyer's partner is active and the cart policy says block.
let f: PartnerFixture;
let policy = { enabled: true, consequence: 'block' };
const interceptor = new PartnerBlockedOrderInterceptor();

const sql = (text: string, params: unknown[] = []): Promise<Array<Record<string, unknown>>> =>
    f.dataSource.query(text, params);

const shop = (): RequestContext => ({ ...f.ctx, apiType: 'shop' }) as never;
const order = (id: number): Order => ({ id, customFields: {} }) as never;

async function buyer(): Promise<{ partnerId: number; counterpartyId: number; orderId: number }> {
    const counterpartyId = await f.counterparty(`P${Math.random()}`);
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(counterpartyId),
        responsibleAdministratorId: '1',
    });
    const [customer] = await sql(
        `INSERT INTO customer ("customFieldsCounterpartyid") VALUES ($1) RETURNING id`,
        [String(counterpartyId)],
    );
    const [row] = await sql(`INSERT INTO "order" ("customerId") VALUES ($1) RETURNING id`, [
        customer.id,
    ]);
    return { partnerId: Number(created.id), counterpartyId, orderId: Number(row.id) };
}

const block = (partnerId: number, removed = false): Promise<unknown> =>
    sql(
        `INSERT INTO partner_block (uuid, number, "partnerId", level, "setByAdministratorId", "setAt", reason, "removedAt")
         VALUES (gen_random_uuid(), $1, $2, 'manager', '3', now(), 'x', ${removed ? 'now()' : 'NULL'})`,
        [String(Math.floor(Math.random() * 1e9)), partnerId],
    );

const addItem = (id: number): Promise<void | string> =>
    interceptor.willAddItemToOrder(shop(), order(id), {} as never);
const placement = (id: number): Promise<void | string> =>
    Promise.resolve(
        partnerBlockedOrderProcess.onTransitionStart?.('AddingItems', 'ArrangingPayment', {
            ctx: shop(),
            order: order(id),
        } as never),
    ) as Promise<void | string>;

beforeAll(async () => {
    f = await createPartnerFixture('partners_blocked_order');
    await sql(
        `CREATE TABLE customer (id serial PRIMARY KEY, "customFieldsCounterpartyid" varchar);
         CREATE TABLE "order" (id serial PRIMARY KEY, "customerId" integer, "customFieldsIsexternal" boolean)`,
    );
    const injector = {
        get: (token: unknown) => {
            if (token === TransactionalConnection) return f.connection;
            if (token === CheckPolicyService) return { resolve: async () => policy };
            return new PartnerBlockService(
                f.connection,
                null as never,
                null as never,
                null as never,
                null as never,
                null as never,
            );
        },
    } as unknown as Injector;
    interceptor.init(injector);
    partnerBlockedOrderProcess.init?.(injector);
});
beforeEach(async () => {
    await f.reset();
    await sql(`TRUNCATE "partner_block", customer, "order" RESTART IDENTITY`);
    policy = { enabled: true, consequence: 'block' };
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('the partner block as an order check with a block consequence', () => {
    it('refuses adding an item and placement while a block is active, and lifting it re-allows', async () => {
        const a = await buyer();
        expect(await addItem(a.orderId)).toBeUndefined();
        await block(a.partnerId);
        expect(await addItem(a.orderId)).toBe(PARTNER_BLOCKED_ERROR_CODE);
        expect(await placement(a.orderId)).toBe(PARTNER_BLOCKED_ERROR_CODE);
        await sql(`UPDATE partner_block SET "removedAt" = now()`);
        expect(await addItem(a.orderId)).toBeUndefined();
        expect(await placement(a.orderId)).toBeUndefined();
    });

    it('stays refused while any of several blocks is active', async () => {
        const a = await buyer();
        await block(a.partnerId, true);
        await block(a.partnerId);
        expect(await placement(a.orderId)).toBe(PARTNER_BLOCKED_ERROR_CODE);
    });

    it('never affects the order of another partner', async () => {
        const a = await buyer();
        const b = await buyer();
        await block(a.partnerId);
        expect(await placement(b.orderId)).toBeUndefined();
        expect(await placement(a.orderId)).toBe(PARTNER_BLOCKED_ERROR_CODE);
    });

    it('follows the policy row: a warn consequence or a disabled check refuses nothing', async () => {
        const a = await buyer();
        await block(a.partnerId);
        policy = { enabled: true, consequence: 'warn' };
        expect(await placement(a.orderId)).toBeUndefined();
        policy = { enabled: false, consequence: 'block' };
        expect(await addItem(a.orderId)).toBeUndefined();
    });

    it('never judges an ERP-imported order', async () => {
        const a = await buyer();
        await block(a.partnerId);
        await sql(`UPDATE "order" SET "customFieldsIsexternal" = true`);
        expect(await placement(a.orderId)).toBeUndefined();
    });

    it('leaves a placed order and the staff API alone', async () => {
        const a = await buyer();
        await block(a.partnerId);
        const moved = await Promise.resolve(
            partnerBlockedOrderProcess.onTransitionStart?.('PaymentSettled', 'Shipped', {
                ctx: shop(),
                order: order(a.orderId),
            } as never),
        );
        expect(moved).toBeUndefined();
        const admin = { ...f.ctx, apiType: 'admin' } as never;
        expect(
            await interceptor.willAddItemToOrder(admin, order(a.orderId), {} as never),
        ).toBeUndefined();
    });
});
