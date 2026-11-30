import { describe, it, expect, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { UnknownOrderUuidError } from '@mivend/plugin-reservation';

import { OrderStateStreamHandler } from '../../handlers/order-state.handler';
import { MissingDependencyError } from '../../types';

const ctx = {} as RequestContext;
const lines = {
    lines: [{ productVariantId: '7', ratioToBase: 1, raw: { reservedQuantity: 1 } }],
    withoutProductId: 0,
    unknownProducts: 0,
};

interface State {
    orderId: string;
    isExternal: boolean;
    storedVersion: string | null;
}

function setup(states: Record<string, State>, skipped: string[] = []) {
    const sync = { handleOrderState: vi.fn() };
    const external = { applyDerived: vi.fn().mockResolvedValue(true), findByErpOrderId: vi.fn() };
    const versions = {
        lockBatch: vi.fn(),
        loadBatch: vi.fn().mockResolvedValue(new Map(Object.entries(states))),
        recordBatch: vi.fn(),
    };
    const dictionary = vi.fn().mockResolvedValue({ get: () => ({}), has: () => false });
    const skippedAsExpired = vi.fn().mockResolvedValue(new Set(skipped));
    const handler = new OrderStateStreamHandler(
        sync as never,
        external as never,
        { resolve: vi.fn().mockResolvedValue(lines) } as never,
        { dictionary } as never,
        versions as never,
        { skippedAsExpired } as never,
    );
    return { handler, sync, external, versions, dictionary, skippedAsExpired };
}

const mivend = (storedVersion: string | null = null): State => ({
    orderId: '1',
    isExternal: false,
    storedVersion,
});
const external = (storedVersion: string | null = null): State => ({
    orderId: '2',
    isExternal: true,
    storedVersion,
});

describe('OrderStateStreamHandler.applyBatch', () => {
    it('reads the stored orders, versions and dictionary once for the whole batch', async () => {
        const { handler, versions, dictionary } = setup({ a: mivend(), b: external() });
        const results = await handler.applyBatch(ctx, [
            { entityId: 'a', payload: { version: '1', statusCode: 'X' } },
            { entityId: 'b', payload: { version: '1', statusCode: 'X' } },
        ]);
        expect(results).toEqual([{ kind: 'applied' }, { kind: 'applied' }]);
        expect(versions.loadBatch).toHaveBeenCalledTimes(1);
        expect(versions.loadBatch).toHaveBeenCalledWith(ctx, 'order-state', ['a', 'b']);
        expect(dictionary).toHaveBeenCalledTimes(1);
    });

    it('routes a mivend order to the reservation sync and an external one to applyDerived', async () => {
        const { handler, sync, external: ext } = setup({ a: mivend(), b: external() });
        await handler.applyBatch(ctx, [
            { entityId: 'a', payload: { version: '1', paidAmount: 1 } },
            { entityId: 'b', payload: { version: '1', paidAmount: 2 } },
        ]);
        expect(sync.handleOrderState).toHaveBeenCalledTimes(1);
        expect(sync.handleOrderState.mock.calls[0][1].orderEntityId).toBe('a');
        expect(ext.applyDerived).toHaveBeenCalledTimes(1);
        expect(ext.applyDerived.mock.calls[0][1]).toBe('b');
        expect(ext.applyDerived.mock.calls[0][2].paidAmountMinor).toBe(200);
    });

    it('returns noop for a stale version, a tombstone and a skipped order, applying the rest', async () => {
        const { handler, sync, versions } = setup({ a: mivend('5'), b: mivend('1') }, ['gone']);
        const results = await handler.applyBatch(ctx, [
            { entityId: 'a', payload: { version: '3' } },
            { entityId: 'b', payload: { version: '2' } },
            { entityId: 'b', payload: { isDeleted: true } },
            { entityId: 'gone', payload: { version: '1' } },
        ]);
        expect(results.map(r => r.kind)).toEqual(['noop', 'applied', 'noop', 'noop']);
        expect(sync.handleOrderState).toHaveBeenCalledTimes(1);
        expect(versions.recordBatch).toHaveBeenCalledWith(
            ctx,
            'order-state',
            new Map([['b', '2']]),
        );
    });

    it('applies rows of one order in order, stores the newest version and drops a lower one after it', async () => {
        const { handler, sync, versions } = setup({ a: mivend('1') });
        const results = await handler.applyBatch(ctx, [
            { entityId: 'a', payload: { version: '2' } },
            { entityId: 'a', payload: { version: '3' } },
            { entityId: 'a', payload: { version: '2' } },
        ]);
        expect(results.map(r => r.kind)).toEqual(['applied', 'applied', 'noop']);
        expect(sync.handleOrderState).toHaveBeenCalledTimes(2);
        expect(versions.recordBatch).toHaveBeenCalledWith(
            ctx,
            'order-state',
            new Map([['a', '3']]),
        );
    });

    it('throws for an unknown order that was not deliberately skipped, so the batch retries row by row', async () => {
        const { handler } = setup({ a: mivend() });
        await expect(
            handler.applyBatch(ctx, [
                { entityId: 'a', payload: { version: '1' } },
                { entityId: 'missing', payload: { version: '1' } },
            ]),
        ).rejects.toBeInstanceOf(UnknownOrderUuidError);
    });

    it('throws for a status missing from the dictionary', async () => {
        const { handler, dictionary } = setup({ a: mivend() });
        dictionary.mockResolvedValue({ get: () => null, has: () => false });
        await expect(
            handler.applyBatch(ctx, [
                { entityId: 'a', payload: { version: '1', statusCode: 'Z' } },
            ]),
        ).rejects.toBeInstanceOf(MissingDependencyError);
    });

    it('looks up skipped orders only for ids with no stored order', async () => {
        const { handler, skippedAsExpired } = setup({ a: mivend() }, ['b']);
        await handler.applyBatch(ctx, [
            { entityId: 'a', payload: { version: '1' } },
            { entityId: 'b', payload: { version: '1' } },
        ]);
        expect(skippedAsExpired).toHaveBeenCalledWith(ctx, ['b']);
    });
});
