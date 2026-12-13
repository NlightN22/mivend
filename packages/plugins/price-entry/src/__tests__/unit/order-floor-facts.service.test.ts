import { describe, it, expect, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { floorFromPurchase } from '../../floor-rule';
import { FloorPriceService } from '../../floor-price.service';
import { OrderFloorFactsService } from '../../order-floor-facts.service';

const ctx = {} as RequestContext;

function floorService(type: object | null, purchase: Array<[string, number]>): FloorPriceService {
    const connection = { getRepository: () => ({ findOne: vi.fn(async () => type) }) };
    const entries = { getForVariants: vi.fn(async () => new Map(purchase)) };
    return new FloorPriceService(connection as never, entries as never);
}

function lineRow(id: number, variant: number, price: number): object {
    return {
        id,
        productVariantId: variant,
        quantity: 2,
        productVariant: { sku: `S${variant}` },
        listPriceIncludesTax: false,
        proratedUnitPrice: price,
        proratedUnitPriceWithTax: price + 1000,
    };
}

function facts(
    floors: FloorPriceService,
    prices: number[],
    granted: Map<string, number> = new Map(),
    approvedPrices = vi.fn(async () => granted),
): Promise<Awaited<ReturnType<OrderFloorFactsService['forOrder']>>> {
    const rows = prices.map((p, i) => lineRow(i + 1, i + 1, p));
    const connection = {
        getRepository: () => ({ find: vi.fn(async () => rows) }),
    };
    const discounts = {
        forOrderId: vi.fn(async () => [{ lineId: '1', reference: 150 }]),
    };
    const svc = new OrderFloorFactsService(
        connection as never,
        floors,
        discounts as never,
        { approvedPrices } as never,
        { getForCustomer: async () => ({ id: 10 }) } as never,
    );
    return svc.forOrder(ctx, '1');
}

vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    ctxQuery: vi.fn(async () => [{ external: mockState.external, customerId: 5 }]),
    findBounded: vi.fn(async (repo: { find: () => Promise<unknown[]> }) => repo.find()),
}));
const mockState = vi.hoisted(() => ({ external: false }));

const purchaseType = { code: 'purchase', isPurchase: true, ceilingMultiplier: 1.25 };

describe('floorFromPurchase', () => {
    it('rounds a fractional floor up and ignores binary noise', () => {
        expect(floorFromPurchase(101, 1.25)).toBe(127);
        expect(floorFromPurchase(100, 1.1)).toBe(110);
        expect(floorFromPurchase(100, 1.25)).toBe(125);
    });
});

describe('OrderFloorFactsService', () => {
    it('passes exactly at the floor and fails one minor unit below', async () => {
        const f = floorService(purchaseType, [
            ['1', 100],
            ['2', 100],
        ]);
        const res = await facts(f, [125, 124]);
        expect(res.map(r => r.status)).toEqual(['ok', 'below-floor']);
        expect(res[0]).toMatchObject({
            floorPrice: 125,
            purchasePrice: 100,
            sku: 'S1',
            quantity: 2,
        });
    });

    it('carries the reference price of a line and null when none is known', async () => {
        const res = await facts(
            floorService(purchaseType, [
                ['1', 100],
                ['2', 100],
            ]),
            [125, 125],
        );
        expect(res.map(r => r.referencePrice)).toEqual([150, null]);
    });

    it('treats a price an automatic discount pushed under the floor as below', async () => {
        const res = await facts(floorService(purchaseType, [['1', 100]]), [90]);
        expect(res[0].status).toBe('below-floor');
    });

    it('rounds a fractional floor up before comparing', async () => {
        const res = await facts(floorService(purchaseType, [['1', 101]]), [126]);
        expect(res[0]).toMatchObject({ floorPrice: 127, status: 'below-floor' });
    });

    it('is no-floor without a purchase entry, a multiplier or an active purchase type', async () => {
        expect((await facts(floorService(purchaseType, []), [1]))[0].status).toBe('no-floor');
        const noMultiplier = { ...purchaseType, ceilingMultiplier: null };
        const res = await facts(floorService(noMultiplier, [['1', 100]]), [1]);
        expect(res[0]).toMatchObject({ status: 'no-floor', floorPrice: null, purchasePrice: 100 });
        expect((await facts(floorService(null, [['1', 100]]), [1]))[0]).toMatchObject({
            status: 'no-floor',
            purchasePrice: null,
        });
    });

    it('counts a line under the floor as in order only at or above the price an approved grant allows', async () => {
        const f = floorService(purchaseType, [
            ['1', 100],
            ['2', 100],
            ['3', 100],
        ]);
        const approvedPrices = vi.fn(
            async () =>
                new Map([
                    ['1', 110],
                    ['2', 110],
                ]),
        );
        const res = await facts(f, [110, 109, 110], new Map(), approvedPrices);
        expect(res.map(r => r.status)).toEqual(['ok', 'below-floor', 'below-floor']);
        expect(approvedPrices).toHaveBeenCalledWith(ctx, 10, ['1', '2', '3']);
    });

    it('does not let a grant cover a line that is not under the floor, and a no-floor line is covered only at the approved price', async () => {
        const f = floorService(purchaseType, [['1', 100]]);
        const ok = await facts(f, [200], new Map([['1', 150]]));
        expect(ok.map(r => r.status)).toEqual(['ok']);
        const noFloor = floorService(null, [['1', 100]]);
        const covered = await facts(noFloor, [150], new Map([['1', 150]]));
        expect(covered.map(r => r.status)).toEqual(['ok']);
        const lower = await facts(noFloor, [149], new Map([['1', 150]]));
        expect(lower.map(r => r.status)).toEqual(['no-floor']);
    });

    it('yields no facts for an order that comes from the ERP', async () => {
        mockState.external = true;
        expect(await facts(floorService(purchaseType, [['1', 100]]), [1])).toEqual([]);
        mockState.external = false;
    });
});
