import { describe, expect, it } from 'vitest';

import { admin, DENIED, staffToken } from '../harness/actors';
import { ORDERS, STAFF, VISIBLE_ORDERS, type ActorKey } from '../seed/fixture-plan';
import { NOT_FOUND, orderOf } from './order-queries';

const DISMISS = `mutation($o: ID!) { dismissErpRestoredNote(orderId: $o) }`;
const TRACE = `query($id: ID!) { order(id: $id) { erpRestoredNoteActive erpTrace { uuid } } }`;

describe('ERP trace of an order follows the order scope (#526)', () => {
    it.each(STAFF.map(s => s.key))(
        '%s reads the trace only of orders it can see',
        async (key: ActorKey) => {
            const token = await staffToken(key);
            for (const { key: orderKey } of ORDERS) {
                const result = await admin<{
                    order: { erpRestoredNoteActive: boolean; erpTrace: unknown[] } | null;
                }>(token, TRACE, { id: orderOf(orderKey).id });
                for (const e of result.errors) expect(e).toMatch(NOT_FOUND);
                const seen = (result.data?.order ?? null) !== null;
                expect(seen, `${key} -> ${orderKey}`).toBe(VISIBLE_ORDERS[key].includes(orderKey));
                if (seen) expect(result.data!.order!.erpTrace).toEqual([]);
            }
        },
    );

    it.each(STAFF.map(s => s.key))(
        '%s can dismiss a note only with the right and only on a visible order',
        async (key: ActorKey) => {
            const token = await staffToken(key);
            for (const { key: orderKey } of ORDERS) {
                const result = await admin<{ dismissErpRestoredNote: boolean }>(token, DISMISS, {
                    o: orderOf(orderKey).id,
                });
                if (result.errors.length) {
                    for (const e of result.errors)
                        expect(e).toMatch(
                            new RegExp(`${DENIED.source}|${NOT_FOUND.source}|Order`, 'i'),
                        );
                    continue;
                }
                expect(VISIBLE_ORDERS[key], `${key} -> ${orderKey}`).toContain(orderKey);
                expect(result.data!.dismissErpRestoredNote).toBe(false);
            }
        },
    );

    it('is refused without a staff session', async () => {
        const result = await admin(undefined as unknown as string, DISMISS, { o: '1' });
        expect(result.errors.length).toBeGreaterThan(0);
    });
});
