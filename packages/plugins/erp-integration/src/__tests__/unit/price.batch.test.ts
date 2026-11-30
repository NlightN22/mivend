import { describe, it, expect, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { PriceStreamHandler } from '../../handlers/price.handler';
import { MissingDependencyError } from '../../types';

const ctx = {} as RequestContext;

function setup(types: Record<string, string>, removed = true) {
    const priceEntryService = {
        upsertByProduct: vi.fn(),
        upsertManyByProduct: vi.fn().mockResolvedValue(undefined),
        removeByProduct: vi.fn().mockResolvedValue(removed),
    };
    const findPriceTypeByExternalId = vi.fn(async (_ctx: unknown, id: string) =>
        types[id] ? { code: types[id] } : null,
    );
    const handler = new PriceStreamHandler(
        { findPriceTypeByExternalId } as never,
        priceEntryService as never,
    );
    return { handler, priceEntryService, findPriceTypeByExternalId };
}

const live = (productId: string, value: string, priceTypeId = 'g1') => ({
    entityId: `${productId}:${priceTypeId}`,
    payload: { productId, priceTypeId, value, isActive: true },
});

describe('PriceStreamHandler.applyBatch', () => {
    it('writes the upserts in one statement and resolves each price type once', async () => {
        const { handler, priceEntryService, findPriceTypeByExternalId } = setup({
            g1: 'WHOLESALE',
        });
        const results = await handler.applyBatch(ctx, [live('p1', '1.5'), live('p2', '2')]);
        expect(results).toEqual([{ kind: 'applied' }, { kind: 'applied' }]);
        expect(findPriceTypeByExternalId).toHaveBeenCalledTimes(1);
        expect(priceEntryService.upsertManyByProduct).toHaveBeenCalledTimes(1);
        expect(priceEntryService.upsertManyByProduct).toHaveBeenCalledWith(ctx, [
            { productExternalId: 'p1', priceTypeCode: 'WHOLESALE', price: 150 },
            { productExternalId: 'p2', priceTypeCode: 'WHOLESALE', price: 200 },
        ]);
        expect(priceEntryService.upsertByProduct).not.toHaveBeenCalled();
    });

    it('returns a noop per row for a payload without ids or value and applies the others', async () => {
        const { handler, priceEntryService } = setup({ g1: 'WHOLESALE' });
        const results = await handler.applyBatch(ctx, [
            { entityId: 'x', payload: { productId: 'p1', priceTypeId: '', value: '1' } },
            live('p2', '2'),
        ]);
        expect(results.map(r => r.kind)).toEqual(['noop', 'applied']);
        expect(priceEntryService.upsertManyByProduct.mock.calls[0][1]).toHaveLength(1);
    });

    it('flushes earlier upserts before a removal and reports its own outcome', async () => {
        const { handler, priceEntryService } = setup({ g1: 'WHOLESALE' }, false);
        const order: string[] = [];
        priceEntryService.upsertManyByProduct.mockImplementation(async () => order.push('upsert'));
        priceEntryService.removeByProduct.mockImplementation(async () => {
            order.push('remove');
            return false;
        });
        const results = await handler.applyBatch(ctx, [
            live('p1', '1'),
            { entityId: 'p1:g1', payload: { isDeleted: true } },
            live('p1', '3'),
        ]);
        expect(results.map(r => r.kind)).toEqual(['applied', 'noop', 'applied']);
        expect(order).toEqual(['upsert', 'remove', 'upsert']);
    });

    it('ends a tombstone for an unknown price type as a noop and throws for a live row', async () => {
        const { handler } = setup({});
        const results = await handler.applyBatch(ctx, [
            { entityId: 'p1:gx', payload: { isDeleted: true } },
        ]);
        expect(results[0]).toMatchObject({ kind: 'noop' });
        await expect(handler.applyBatch(ctx, [live('p1', '1', 'gx')])).rejects.toThrow(
            MissingDependencyError,
        );
    });
});
