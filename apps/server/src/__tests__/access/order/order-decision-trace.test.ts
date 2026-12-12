import { beforeAll, describe, expect, it } from 'vitest';

import { admin, customerToken, shop, staff, staffToken } from '../harness/actors';
import { STAFF, VISIBLE_ORDERS, type ActorKey, type OrderKey } from '../seed/fixture-plan';
import { ALL_ORDERS, NOT_FOUND, orderOf } from './order-queries';

const TRACE = `query($id: ID!) { orderLineDecisionTrace(orderId: $id) { orderLineId kind ruleId basePrice candidates { ruleId reason } } }`;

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
