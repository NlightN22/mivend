import { Client } from 'pg';
import { afterEach, beforeAll, describe, expect, inject, it } from 'vitest';

import { admin, customerToken, shop, staff, staffToken } from '../harness/actors';
import { testDbConnection } from '../harness/test-database';
import { STAFF, VISIBLE_ORDERS, type ActorKey, type OrderKey } from '../seed/fixture-plan';
import { ALL_ORDERS, NOT_FOUND, orderOf } from './order-queries';

const TRACE = `query($id: ID!, $allSets: Boolean) { orderLineDecisionTrace(orderId: $id, allSets: $allSets) { orderLineId confirmationNo isCurrentSet
    kind ruleId basePrice unitPrice storedUnitPrice captureMismatch matchesCurrentPrice setMatchesCurrentPrices
    candidates { ruleId reason } } }`;

interface TraceRow {
    orderLineId: string;
    confirmationNo: number;
    isCurrentSet: boolean;
    unitPrice: number;
    storedUnitPrice: number;
    captureMismatch: boolean;
    matchesCurrentPrice: boolean;
    setMatchesCurrentPrices: boolean;
}

describe.each(STAFF.map(s => s.key))('order decision trace for %s', (key: ActorKey) => {
    let token: string;
    const expected = new Set<OrderKey>(VISIBLE_ORDERS[key]);

    beforeAll(async () => {
        token = await staffToken(key);
    });

    it('is answered exactly for the orders the actor sees; a hidden order looks like a missing one', async () => {
        if (staff(key).scope !== 'all') expect(expected.size).toBeLessThan(ALL_ORDERS.length);
        for (const o of ALL_ORDERS) {
            const result = await admin<{ orderLineDecisionTrace: unknown[] }>(token, TRACE, {
                id: orderOf(o).id,
            });
            if (expected.has(o)) {
                expect(result.errors, `order ${o}`).toEqual([]);
            } else {
                expect(result.data?.orderLineDecisionTrace ?? null, `order ${o}`).toBeNull();
                expect(result.errors.join(' '), `order ${o}`).toMatch(NOT_FOUND);
            }
        }
    });
});

describe('order decision trace is not a client surface', () => {
    it('does not exist in the Shop API, for a customer or a guest', async () => {
        const id = orderOf('a-own').id;
        const asCustomer = await shop(await customerToken('customer-a'), TRACE, { id });
        expect(asCustomer.errors.join(' ')).toMatch(/Cannot query field "orderLineDecisionTrace"/);
        const asGuest = await shop('', TRACE, { id });
        expect(asGuest.errors.join(' ')).toMatch(/Cannot query field "orderLineDecisionTrace"/);
    });
});

async function trace(orderId: string, allSets = false): Promise<TraceRow[]> {
    const result = await admin<{ orderLineDecisionTrace: TraceRow[] }>(
        await staffToken('superadmin'),
        TRACE,
        { id: orderId, allSets },
    );
    expect(result.errors).toEqual([]);
    return result.data!.orderLineDecisionTrace;
}

async function sql(statement: string): Promise<void> {
    const client = new Client({ ...testDbConnection(), database: inject('accessDatabase') });
    await client.connect();
    try {
        await client.query(statement);
    } finally {
        await client.end();
    }
}

// The seed placed these orders through the real storefront checkout, so the order state machine ran
// the registered process; nothing here calls the service.
describe('the real placement transition writes the decision trace', () => {
    let restore: (() => Promise<void>) | null = null;

    // Later files of the serial runner use the seeded cart of customer-a in AddingItems.
    afterEach(async () => {
        await restore?.();
        restore = null;
    });

    it('every seeded placed order has a current set matching its lines, and its sets run 1..N without a gap', async () => {
        for (const o of ALL_ORDERS) {
            const rows = await trace(orderOf(o).id, true);
            expect(rows.length, `order ${o}`).toBeGreaterThan(0);
            const sets = [...new Set(rows.map(r => r.confirmationNo))];
            expect(sets, `order ${o}`).toEqual(sets.map((_, i) => i + 1));
            const newest = sets[sets.length - 1];
            for (const row of rows) {
                expect(row.isCurrentSet, `order ${o}`).toBe(row.confirmationNo === newest);
            }
            for (const row of rows.filter(r => r.isCurrentSet)) {
                expect(row.captureMismatch, `order ${o}`).toBe(false);
            }
        }
    });

    it('a failing trace write stops the transition and leaves the cart; the retry confirms', async () => {
        const customer = await customerToken('customer-a');
        const placed = orderOf('a-own');
        const lines = await admin<{ order: { lines: { productVariant: { id: string } }[] } }>(
            await staffToken('superadmin'),
            `query($id: ID!) { order(id: $id) { lines { productVariant { id } } } }`,
            { id: placed.id },
        );
        const CART = `{ activeOrder { id lines { id } } }`;
        const before = await shop<{ activeOrder: { lines: { id: string }[] } | null }>(
            customer,
            CART,
        );
        const keep = new Set((before.data!.activeOrder?.lines ?? []).map(l => l.id));
        restore = async () => {
            await shop(
                customer,
                `mutation { transitionOrderToState(state: "AddingItems") { __typename } }`,
            );
            const now = await shop<{ activeOrder: { lines: { id: string }[] } | null }>(
                customer,
                CART,
            );
            for (const line of now.data!.activeOrder?.lines ?? []) {
                if (keep.has(line.id)) continue;
                await shop(
                    customer,
                    `mutation($id: ID!) { removeOrderLine(orderLineId: $id) { __typename } }`,
                    {
                        id: line.id,
                    },
                );
            }
        };
        const added = await shop<{ addItemToOrder: { id?: string; __typename: string } }>(
            customer,
            `mutation($v: ID!, $p: ID!) {
                setPreferredTradingPoint(tradingPointId: $p)
                addItemToOrder(productVariantId: $v, quantity: 1) { __typename ... on Order { id } }
            }`,
            { v: lines.data!.order.lines[0].productVariant.id, p: placed.pointId },
        );
        expect(added.errors).toEqual([]);
        const orderId = added.data!.addItemToOrder.id!;
        const methods = await shop<{ eligibleShippingMethods: { id: string; code: string }[] }>(
            customer,
            `{ eligibleShippingMethods { id code } }`,
        );
        const pickup = methods.data!.eligibleShippingMethods.find(m => m.code === 'pickup')!;
        const shipping = await shop(
            customer,
            `mutation($id: [ID!]!) { setOrderShippingMethod(shippingMethodId: $id) { __typename } }`,
            { id: [pickup.id] },
        );
        expect(shipping.errors).toEqual([]);

        const TO_PAYMENT = `mutation { transitionOrderToState(state: "ArrangingPayment") { __typename } }`;
        const STATE = `{ activeOrder { state } }`;
        // The cart may be an order an earlier test already placed, so the refusal is judged against what it had.
        const baseline = await trace(orderId);
        // The access runner is serial, so a table-wide trigger cannot hit another test's writes.
        await sql(`CREATE OR REPLACE FUNCTION trace_write_refused() RETURNS trigger AS $$
            BEGIN RAISE EXCEPTION 'trace write refused'; END $$ LANGUAGE plpgsql`);
        await sql(`CREATE TRIGGER trace_write_refused BEFORE INSERT ON price_decision_trace
            FOR EACH ROW WHEN (NEW."orderId" = ${Number(orderId)}) EXECUTE FUNCTION trace_write_refused()`);
        try {
            const refused = await shop(customer, TO_PAYMENT);
            expect(refused.errors.join(' ')).toMatch(/trace write refused/);
            const state = await shop<{ activeOrder: { state: string } }>(customer, STATE);
            expect(state.data!.activeOrder.state).toBe('AddingItems');
            expect(await trace(orderId)).toEqual(baseline);
        } finally {
            await sql(`DROP TRIGGER IF EXISTS trace_write_refused ON price_decision_trace`);
            await sql(`DROP FUNCTION IF EXISTS trace_write_refused()`);
        }

        const retry = await shop(customer, TO_PAYMENT);
        expect(retry.errors).toEqual([]);
        const rows = await trace(orderId);
        const known = new Set(baseline.map(r => r.confirmationNo));
        const fresh = rows.filter(r => !known.has(r.confirmationNo));
        expect(fresh.length).toBeGreaterThan(0);
        expect(new Set(fresh.map(r => r.confirmationNo)).size).toBe(1);
    });
});
