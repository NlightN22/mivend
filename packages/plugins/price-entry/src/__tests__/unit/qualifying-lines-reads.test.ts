import { describe, expect, it, vi } from 'vitest';
import type { Order, RequestContext } from '@vendure/core';

import { LookupMemo } from '../../lookup-memo';
import { QualifyingLinesService } from '../../qualifying-lines';

const ctx = {} as RequestContext;

function setup(): { service: QualifyingLinesService; snapshot: ReturnType<typeof vi.fn> } {
    const snapshot = vi.fn(async () => ({
        free: new Map(),
        held: new Map(),
        reserved: new Set(),
        caps: new Map(),
    }));
    return { service: new QualifyingLinesService({ snapshot } as never), snapshot };
}

// A catalog page asks once per card; the stock read must not grow with the cards (#514).
async function catalogPage(service: QualifyingLinesService, order: Order): Promise<void> {
    const memo = new LookupMemo();
    await Promise.all(
        Array.from({ length: 48 }, (_, i) => {
            const variantId = `v${i}`;
            const line = order.lines.find(l => String(l.productVariantId) === variantId);
            return service.forOrder(
                ctx,
                order,
                { variantId, quantity: line?.quantity ?? 0, lineId: line && String(line.id) },
                memo,
            );
        }),
    );
}

describe('stock reads of a catalog page (#514)', () => {
    it('reads the stock once for all cards with a non-empty cart', async () => {
        const { service, snapshot } = setup();
        await catalogPage(service, {
            id: 1,
            lines: [
                { id: 10, productVariantId: 'v3', quantity: 2 },
                { id: 11, productVariantId: 'v7', quantity: 1 },
            ],
        } as unknown as Order);
        expect(snapshot).toHaveBeenCalledTimes(1);
    });

    it('reads no stock at all with an empty cart', async () => {
        const { service, snapshot } = setup();
        await catalogPage(service, { lines: [] } as unknown as Order);
        expect(snapshot).not.toHaveBeenCalled();
    });
});
