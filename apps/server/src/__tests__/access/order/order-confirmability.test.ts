import { Client } from 'pg';
import { describe, expect, inject, it } from 'vitest';

import { admin, staffToken } from '../harness/actors';
import type { GqlResult } from '../harness/graphql';
import { testDbConnection } from '../harness/test-database';
import { ORDERS, STAFF, VISIBLE_ORDERS, type ActorKey } from '../seed/fixture-plan';
import { NOT_FOUND, orderOf } from './order-queries';

const CONFIRMABILITY = `query($id: ID!) { orderConfirmability(orderId: $id) { allowed reasons } }`;

interface Answer {
    orderConfirmability: { allowed: boolean; reasons: string[] };
}

const read = (token: string, id: string): Promise<GqlResult<Answer>> =>
    admin<Answer>(token, CONFIRMABILITY, { id });

async function setApprovalState(orderId: string, state: string): Promise<string> {
    const client = new Client({ ...testDbConnection(), database: inject('accessDatabase') });
    await client.connect();
    try {
        const id = Number(orderId.replace(/\D/g, ''));
        const { rows } = await client.query<{ state: string }>(
            `SELECT "customFieldsApprovalstate" AS state FROM "order" WHERE id = $1`,
            [id],
        );
        await client.query(`UPDATE "order" SET "customFieldsApprovalstate" = $2 WHERE id = $1`, [
            id,
            state,
        ]);
        return rows[0].state;
    } finally {
        await client.end();
    }
}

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

// Real Order entity: the approval state is an embedded custom field.
describe('an order waiting for an external approval', () => {
    it('is reported as not confirmable, and the confirmation is refused', async () => {
        const token = await staffToken('superadmin');
        const { id } = orderOf(ORDERS[0].key);
        const before = await setApprovalState(id, 'AWAITING_APPROVAL');
        try {
            const result = await read(token, id);
            expect(result.errors).toEqual([]);
            expect(result.data!.orderConfirmability.reasons).toContain('APPROVAL_PENDING');
            const confirm = await admin(
                token,
                `mutation($id: ID!) { confirmOrder(orderId: $id, reservationDays: 3) { id } }`,
                { id },
            );
            expect(confirm.errors.join()).toMatch(/waiting for an external approval/);
        } finally {
            await setApprovalState(id, before);
        }
    });
});
