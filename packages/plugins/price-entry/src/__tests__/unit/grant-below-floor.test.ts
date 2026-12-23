import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import type { DiscountGrantInput } from '../../discount-grant.types';
import { GrantBelowFloorService } from '../../grant-below-floor.service';

const ctx = {} as RequestContext;
const input = (over: Partial<DiscountGrantInput> = {}): DiscountGrantInput => ({
    priceTypeCode: 'WHOLESALE',
    facetCode: 'brand',
    facetValueCode: 'acme',
    percent: 7,
    validFrom: '2026-01-01T00:00:00.000Z',
    validTo: '2099-01-01T00:00:00.000Z',
    justification: 'why',
    allowsBelowFloor: true,
    ...over,
});
const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => String(i + 1));

function setup(scan: unknown) {
    const scanFn = vi.fn().mockResolvedValue(scan);
    return { service: new GrantBelowFloorService({ scan: scanFn } as never), scanFn };
}

describe('grant below the floor price: filing rules', () => {
    it('asks for nothing when the grant does not ask for it', async () => {
        const { service, scanFn } = setup({ outcome: 'ok', lines: [] });
        expect(await service.plan(ctx, input({ allowsBelowFloor: false }), [])).toBeNull();
        expect(scanFn).not.toHaveBeenCalled();
    });

    it('refuses a company-wide grant and more than the 200 one approval carries', async () => {
        const { service } = setup({ outcome: 'ok', lines: [] });
        await expect(service.plan(ctx, input(), [])).rejects.toThrow(/1 to 200 counterparties/);
        await expect(service.plan(ctx, input(), ids(201))).rejects.toThrow(
            /1 to 200 counterparties/,
        );
        await expect(service.plan(ctx, input(), ids(200))).resolves.toEqual([]);
    });

    it('refuses a grant without a product group: the whole assortment is not a scope', async () => {
        const { service, scanFn } = setup({ outcome: 'ok', lines: [] });
        await expect(
            service.plan(ctx, input({ facetCode: null, facetValueCode: null }), ids(1)),
        ).rejects.toThrow(/product group/);
        expect(scanFn).not.toHaveBeenCalled();
    });

    it('refuses when too many positions fall under the floor', async () => {
        const { service } = setup({ outcome: 'too-many', limit: 200 });
        await expect(service.plan(ctx, input(), ids(1))).rejects.toThrow(/More than 200/);
    });

    it('refuses a grant that would leave a position free, the approvals service takes no zero price', async () => {
        const { service } = setup({
            outcome: 'ok',
            lines: [{ variantId: '9', unitPrice: 0, reason: 'below-floor' }],
        });
        await expect(service.plan(ctx, input({ percent: 100 }), ids(1))).rejects.toThrow(
            /price above zero/,
        );
    });

    it('returns the positions, or an empty list when nothing is under the floor', async () => {
        const lines = [{ variantId: '9', reason: 'below-floor' }];
        const { service, scanFn } = setup({ outcome: 'ok', lines });
        expect(await service.plan(ctx, input(), ids(2))).toEqual(lines);
        expect(scanFn).toHaveBeenCalledWith(
            ctx,
            expect.objectContaining({
                priceTypeCode: 'WHOLESALE',
                facetCode: 'brand',
                facetValueCode: 'acme',
                percent: 7,
                counterpartyIds: [1, 2],
            }),
        );
    });
});
