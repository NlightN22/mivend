import { describe, expect, it } from 'vitest';
import type { Order, RequestContext } from '@vendure/core';

import { freeStock, stubQualifyingLines } from '../stock-stub';

const ctx = {} as RequestContext;
const order = {
    id: 1,
    lines: [
        { id: 10, productVariantId: 'v1', quantity: 4, linePriceWithTax: 4000 },
        { id: 11, productVariantId: 'v1', quantity: 2, linePriceWithTax: 2000 },
        { id: 12, productVariantId: 'v2', quantity: 3, linePriceWithTax: 900 },
    ],
} as unknown as Order;

describe('qualifying lines (#514)', () => {
    it('keeps the ordered quantity and counts only the secured one, with its line total', async () => {
        freeStock.set('v1', 5);
        freeStock.set('v2', 0);
        const lines = await stubQualifyingLines().forOrder(ctx, order);
        expect(lines.map(l => [l.lineId, l.ordered, l.quantity, l.amount])).toEqual([
            ['10', 4, 4, 4000],
            ['11', 2, 1, 1000],
            ['12', 3, 0, 0],
        ]);
        freeStock.clear();
    });

    it('replaces no line when the variant has several and no line is named', async () => {
        const lines = await stubQualifyingLines().forOrder(ctx, order, {
            variantId: 'v1',
            quantity: 2,
        });
        expect(lines.map(l => l.quantity)).toEqual([4, 2, 3]);
    });

    it('substitutes the priced quantity on its own line only, and appends a variant not yet ordered', async () => {
        const service = stubQualifyingLines();
        const hinted = await service.forOrder(ctx, order, {
            variantId: 'v1',
            quantity: 7,
            lineId: '11',
        });
        expect(hinted.map(l => l.quantity)).toEqual([4, 7, 3]);
        const added = await service.forOrder(ctx, order, { variantId: 'v3', quantity: 2 });
        expect(added.map(l => [l.variantId, l.quantity])).toEqual([
            ['v1', 4],
            ['v1', 2],
            ['v2', 3],
            ['v3', 2],
        ]);
    });
});
