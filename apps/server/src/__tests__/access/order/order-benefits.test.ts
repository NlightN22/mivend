import { beforeAll, describe, expect, it } from 'vitest';

import { admin, staff, staffToken } from '../harness/actors';
import { STAFF, VISIBLE_ORDERS, type ActorKey, type OrderKey } from '../seed/fixture-plan';
import { ALL_ORDERS, NOT_FOUND, orderOf } from './order-queries';

const BENEFITS = `query($id: ID!) { orderBenefits(orderId: $id) {
    applied { sourceKind sourceNumber sourceTitle percent lineCount }
    next { orderLineId addQuantity percent } } }`;

interface Benefits {
    applied: Array<{ percent: number; lineCount: number }>;
    next: unknown[];
}

describe.each(STAFF.map(s => s.key))('order benefits for %s', (key: ActorKey) => {
    let token: string;
    const expected = new Set<OrderKey>(VISIBLE_ORDERS[key]);

    beforeAll(async () => {
        token = await staffToken(key);
    });

    it('is answered exactly for the orders the actor sees; a hidden order looks like a missing one', async () => {
        if (staff(key).scope !== 'all') expect(expected.size).toBeLessThan(ALL_ORDERS.length);
        for (const o of ALL_ORDERS) {
            const result = await admin<{ orderBenefits: Benefits }>(token, BENEFITS, {
                id: orderOf(o).id,
            });
            if (expected.has(o)) {
                expect(result.errors, `order ${o}`).toEqual([]);
                expect(result.data?.orderBenefits.applied, `order ${o}`).toBeInstanceOf(Array);
            } else {
                expect(result.data?.orderBenefits ?? null, `order ${o}`).toBeNull();
                expect(result.errors.join(' '), `order ${o}`).toMatch(NOT_FOUND);
            }
        }
    });
});

describe('order benefits of a placed order', () => {
    it('lists the stored decisions and no next steps', async () => {
        const token = await staffToken('superadmin');
        for (const o of ALL_ORDERS) {
            const result = await admin<{ orderBenefits: Benefits }>(token, BENEFITS, {
                id: orderOf(o).id,
            });
            expect(result.errors, `order ${o}`).toEqual([]);
            expect(result.data!.orderBenefits.next, `order ${o}`).toEqual([]);
        }
    });
});
