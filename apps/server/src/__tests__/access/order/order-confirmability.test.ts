import { describe, expect, it } from 'vitest';

import { admin, staffToken } from '../harness/actors';
import type { GqlResult } from '../harness/graphql';
import { ORDERS, STAFF, VISIBLE_ORDERS, type ActorKey } from '../seed/fixture-plan';
import { NOT_FOUND, orderOf } from './order-queries';

const CONFIRMABILITY = `query($id: ID!) { orderConfirmability(orderId: $id) { allowed reasons } }`;

interface Answer {
    orderConfirmability: { allowed: boolean; reasons: string[] };
}

const read = (token: string, id: string): Promise<GqlResult<Answer>> =>
    admin<Answer>(token, CONFIRMABILITY, { id });

describe('orderConfirmability follows the order scope', () => {
    it.each(STAFF.map(s => s.key))('%s gets an answer only for visible orders', async key => {
        const token = await staffToken(key as ActorKey);
        for (const { key: orderKey } of ORDERS) {
            const result = await read(token, orderOf(orderKey).id);
            if (VISIBLE_ORDERS[key as ActorKey].includes(orderKey)) {
                expect(result.errors, `${key} -> ${orderKey}`).toEqual([]);
            } else {
                expect(result.errors.length, `${key} -> ${orderKey}`).toBeGreaterThan(0);
                for (const e of result.errors) expect(e).toMatch(NOT_FOUND);
            }
        }
    });

    it('is refused without a staff session', async () => {
        const result = await read(undefined as unknown as string, orderOf(ORDERS[0].key).id);
        expect(result.errors.length).toBeGreaterThan(0);
    });
});
