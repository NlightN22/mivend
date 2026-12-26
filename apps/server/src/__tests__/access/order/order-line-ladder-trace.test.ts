import { beforeAll, describe, expect, it } from 'vitest';

import { admin, staff, staffToken } from '../harness/actors';
import { STAFF, VISIBLE_ORDERS, type ActorKey, type OrderKey } from '../seed/fixture-plan';
import { ALL_ORDERS, NOT_FOUND, orderOf } from './order-queries';

const TRACE = `query($id: ID!) { orderLineLadderTrace(orderId: $id) {
    orderLineId priceTypeCode facets pieceWeightKg candidates { ruleId reason } } }`;

describe.each(STAFF.map(s => s.key))('order line ladder trace for %s', (key: ActorKey) => {
    let token: string;
    const expected = new Set<OrderKey>(VISIBLE_ORDERS[key]);

    beforeAll(async () => {
        token = await staffToken(key);
    });

    it('is answered exactly for the orders the actor sees; a hidden order looks like a missing one', async () => {
        if (staff(key).scope !== 'all') expect(expected.size).toBeLessThan(ALL_ORDERS.length);
        for (const o of ALL_ORDERS) {
            const result = await admin<{ orderLineLadderTrace: unknown[] }>(token, TRACE, {
                id: orderOf(o).id,
            });
            if (expected.has(o)) {
                expect(result.errors, `order ${o}`).toEqual([]);
                expect(result.data?.orderLineLadderTrace, `order ${o}`).toBeInstanceOf(Array);
            } else {
                expect(result.data?.orderLineLadderTrace ?? null, `order ${o}`).toBeNull();
                expect(result.errors.join(' '), `order ${o}`).toMatch(NOT_FOUND);
            }
        }
    });
});
