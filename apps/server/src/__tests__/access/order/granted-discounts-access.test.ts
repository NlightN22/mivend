import { describe, expect, it } from 'vitest';

import { admin, customerToken, seed, shop, staffToken } from '../harness/actors';
import {
    GRANTED_DISCOUNT_AMOUNT_MINOR as AMOUNT,
    GRANTED_DISCOUNT_NUMBERS as N,
    GRANTED_DISCOUNT_SECRET_CONDITION,
} from '../seed/fixture-plan';

const QUERY = `query($id: ID!) { grantedDiscountsForOrder(orderId: $id) {
    documentNumber currencyCode items { productId productName sku amountMinor } } }`;

type Result = {
    grantedDiscountsForOrder: { documentNumber: string; items: { amountMinor: number }[] }[];
};

const orderA = (): string => seed().ordering.orders['a-own'].id;
const orderB = (): string => seed().ordering.orders['b-own'].id;

describe('grantedDiscountsForOrder follows the customer own-order scope', () => {
    it('the owner sees posted shipment facts of the own order in minor units and nothing internal', async () => {
        const r = await shop<Result>(await customerToken('customer-a'), QUERY, { id: orderA() });
        expect(r.errors).toEqual([]);
        const shipments = r.data!.grantedDiscountsForOrder;
        expect(shipments.map(s => s.documentNumber)).toEqual([N.own]);
        expect(shipments[0].items.map(i => i.amountMinor)).toEqual([AMOUNT.own]);
        expect(JSON.stringify(r)).not.toContain(GRANTED_DISCOUNT_SECRET_CONDITION);
    });

    it('another customer gets an empty list for a foreign order and the own facts for their own', async () => {
        const token = await customerToken('customer-b');
        const foreign = await shop<Result>(token, QUERY, { id: orderA() });
        expect(foreign.data!.grantedDiscountsForOrder).toEqual([]);
        const own = await shop<Result>(token, QUERY, { id: orderB() });
        expect(own.data!.grantedDiscountsForOrder.map(s => s.documentNumber)).toEqual([N.foreign]);
    });

    it('an unknown order answers an empty list', async () => {
        const r = await shop<Result>(await customerToken('customer-a'), QUERY, { id: '999999' });
        expect(r.data!.grantedDiscountsForOrder).toEqual([]);
    });

    it('the query is not part of the admin API', async () => {
        const r = await admin<Result>(await staffToken('superadmin'), QUERY, { id: orderA() });
        expect(r.errors?.length).toBeGreaterThan(0);
    });
});
