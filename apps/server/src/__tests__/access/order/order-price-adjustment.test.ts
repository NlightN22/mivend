import { beforeAll, describe, expect, it } from 'vitest';

import { admin, staffToken } from '../harness/actors';
import { orderOf } from './order-queries';

interface Line {
    id: string;
    quantity: number;
    unitPriceWithTax: number;
}

const LINES = `query($id: ID!) { order(id: $id) { state lines { id quantity unitPriceWithTax } } }`;
const ADJUST = `mutation($o: ID!, $l: ID!, $p: Int!) {
    requestPriceAdjustment(orderId: $o, orderLineId: $l, requestedPrice: $p) { decision } }`;
const REVERT = `mutation($o: ID!, $l: ID!) { revertOrderLineDiscount(orderId: $o, orderLineId: $l) }`;

// The order has no proformas, so the edit leaves nothing other specs read behind (#437).
describe('manual price on a placed order', () => {
    let token: string;
    const id = (): string => orderOf('none').id;

    async function order(): Promise<{ state: string; line: Line }> {
        const result = await admin<{ order: { state: string; lines: Line[] } }>(token, LINES, {
            id: id(),
        });
        expect(result.errors).toEqual([]);
        const { state, lines } = result.data!.order;
        return { state, line: lines[0] };
    }

    beforeAll(async () => {
        token = await staffToken('superadmin');
    });

    it('saves a raised and a lowered price and returns to the automatic one', async () => {
        const before = await order();
        expect(before.state).toBe('PaymentAuthorized');
        const target = { o: id(), l: before.line.id };

        for (const price of [
            before.line.unitPriceWithTax + 500,
            before.line.unitPriceWithTax - 500,
        ]) {
            const result = await admin(token, ADJUST, { ...target, p: price });
            expect(result.errors).toEqual([]);
            const after = await order();
            expect(after.state).toBe('PaymentAuthorized');
            expect(after.line).toEqual({ ...before.line, unitPriceWithTax: price });
        }

        const reverted = await admin(token, REVERT, target);
        expect(reverted.errors).toEqual([]);
        expect((await order()).line).toEqual(before.line);
    });
});
