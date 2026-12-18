import { beforeAll, describe, expect, it } from 'vitest';

import { admin, staffToken } from '../harness/actors';
import { categorySku } from '../seed/category-plan';
import { orderOf } from './order-queries';

interface Line {
    id: string;
    quantity: number;
    unitPriceWithTax: number;
}

const LINES = `query($id: ID!) { order(id: $id) { state lines { id quantity unitPriceWithTax } } }`;
const ADJUST = `mutation($o: ID!, $l: ID!, $p: Int!) {
    requestPriceAdjustment(orderId: $o, orderLineId: $l, requestedPrice: $p) { decision } }`;
const DISCOUNTS = `query($id: ID!) { orderLineDiscounts(orderId: $id) {
    orderLineId discountPercent referencePrice unitPrice } }`;
const PRICING = `query($id: ID!) { order(id: $id) { lines { id quantity unitPriceWithTax
    proratedUnitPriceWithTax customFields { manualUnitPrice } } } }`;
const ADD = `mutation($o: ID!, $s: String!) { addOrderLineBySku(orderId: $o, sku: $s, quantity: 1) }`;
const REMOVE = `mutation($o: ID!, $l: ID!) { removeOrderLine(orderId: $o, orderLineId: $l) }`;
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

    // The edit re-prices every line of the order, so the neighbour must come out as it went in.
    it("keeps a neighbouring line's manual price and discount when another line's price changes", async () => {
        const first = (await order()).line;
        async function ok<T = unknown>(
            query: string,
            variables: Record<string, unknown>,
        ): Promise<T> {
            const result = await admin<T>(token, query, variables);
            expect(result.errors).toEqual([]);
            return result.data!;
        }
        await ok(ADD, { o: id(), s: categorySku('vis-a') });
        let neighbourId: string | undefined;
        try {
            const pricing = async (): Promise<{ line: unknown; discount: unknown }> => {
                const { order: found } = await ok<{ order: { lines: Line[] } }>(PRICING, {
                    id: id(),
                });
                const { orderLineDiscounts } = await ok<{
                    orderLineDiscounts: { orderLineId: string }[];
                }>(DISCOUNTS, { id: id() });
                neighbourId = found.lines.find(l => l.id !== first.id)!.id;
                return {
                    line: found.lines.find(l => l.id === neighbourId),
                    discount: orderLineDiscounts.find(d => d.orderLineId === neighbourId),
                };
            };
            const added = (await pricing()).discount as { unitPrice: number };
            const manual = added.unitPrice - 10;
            await ok(ADJUST, { o: id(), l: neighbourId, p: manual });
            const before = await pricing();
            expect(before.line).toMatchObject({
                unitPriceWithTax: manual,
                customFields: { manualUnitPrice: manual },
            });
            expect(
                (before.discount as { discountPercent: number }).discountPercent,
            ).toBeGreaterThan(0);

            await ok(ADJUST, { o: id(), l: first.id, p: first.unitPriceWithTax + 500 });
            expect(await pricing()).toEqual(before);
            await ok(REVERT, { o: id(), l: first.id });
            expect(await pricing()).toEqual(before);
        } finally {
            if (neighbourId) await ok(REMOVE, { o: id(), l: neighbourId });
        }
        expect((await order()).line).toEqual(first);
    });
});
