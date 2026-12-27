import { describe, expect, it, vi } from 'vitest';
import { Permission } from '@vendure/common/lib/generated-types';
import { EntityNotFoundError, PERMISSIONS_METADATA_KEY } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

import { PriceDecisionTraceResolver } from '../../price-decision-trace.resolver';

const ctx = {} as RequestContext;
const row = {
    orderLineId: 4,
    unitAmount: 100,
    quantity: 3,
    unitPrice: 900,
    storedUnitPrice: 950,
    confirmationNo: 2,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    kind: 'ladder',
};

const forOrder = vi.fn(async () => [
    { row, isCurrentSet: true, matchesCurrentPrice: false, setMatchesCurrentPrices: false },
]);
const build = (visible: string[]): PriceDecisionTraceResolver =>
    new PriceDecisionTraceResolver(
        { forOrder } as never,
        {
            readableIds: async (_c: unknown, ids: string[]) =>
                new Set(ids.filter(i => visible.includes(i))),
        } as never,
    );

describe('PriceDecisionTraceResolver', () => {
    it('needs the order read right', () => {
        const proto = PriceDecisionTraceResolver.prototype as unknown as Record<string, unknown>;
        const allowed = Reflect.getMetadata(
            PERMISSIONS_METADATA_KEY,
            proto.orderLineDecisionTrace as object,
        ) as string[];
        expect(allowed).toEqual([Permission.ReadOrder]);
    });

    it('returns the set number, confirmation time, line amount and the staleness flags of a visible order', async () => {
        const [out] = await build(['9']).orderLineDecisionTrace(ctx, { orderId: '9' });
        expect(out).toMatchObject({
            orderLineId: '4',
            confirmationNo: 2,
            lineAmount: 300,
            confirmedAt: row.createdAt,
            isCurrentSet: true,
            matchesCurrentPrice: false,
            setMatchesCurrentPrices: false,
            captureMismatch: true,
        });
        expect(forOrder).toHaveBeenCalledWith(ctx, '9', false);
    });

    it('asks for every set on request', async () => {
        await build(['9']).orderLineDecisionTrace(ctx, { orderId: '9', allSets: true });
        expect(forOrder).toHaveBeenLastCalledWith(ctx, '9', true);
    });

    it('answers an order outside the actor scope like a missing one', async () => {
        await expect(
            build([]).orderLineDecisionTrace(ctx, { orderId: '9' }),
        ).rejects.toBeInstanceOf(EntityNotFoundError);
    });
});
