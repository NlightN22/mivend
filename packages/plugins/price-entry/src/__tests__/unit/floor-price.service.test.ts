import { describe, it, expect, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { RebateReserveUnreadableError } from '@mivend/plugin-rebate';

import { FloorPriceService } from '../../floor-price.service';
import { RebateReserveProvider } from '../../rebate-reserve.provider';

const ctx = {} as RequestContext;

function make(
    type: unknown,
    purchase: Map<string, number>,
    reserve?: RebateReserveProvider,
): FloorPriceService {
    const connection = { getRepository: () => ({ findOne: vi.fn(async () => type) }) };
    const entries = { getForVariants: vi.fn(async () => purchase) };
    return new FloorPriceService(connection as never, entries as never, reserve);
}

describe('FloorPriceService.forVariants', () => {
    it('multiplies the purchase price by the multiplier of the purchase type', async () => {
        const svc = make({ code: 'p', ceilingMultiplier: 1.5 }, new Map([['v1', 100]]));
        expect((await svc.forVariants(ctx, ['v1', 'v2'])).get('v1')).toBe(150);
    });

    it('adds the rebate reserve of the unit to the floor; no reserve means the plain floor', async () => {
        const reserve = {
            unitReserves: vi.fn(
                async () =>
                    new Map([
                        [
                            'v1',
                            {
                                reserve: 7,
                                refs: [
                                    {
                                        number: '12',
                                        ratePercent: 5,
                                        uuid: 'u12',
                                        kind: 'agreement' as const,
                                    },
                                ],
                            },
                        ],
                    ]),
            ),
        };
        const purchase = new Map([
            ['v1', 100],
            ['v2', 100],
        ]);
        const svc = make({ code: 'p', ceilingMultiplier: 1.5 }, purchase, reserve);
        const floors = await svc.forVariants(ctx, ['v1', 'v2'], [5]);
        expect(floors.get('v1')).toBe(157);
        expect(floors.get('v2')).toBe(150);
        const details = await svc.detailsForVariants(ctx, ['v1', 'v2'], [5]);
        expect(details.get('v1')).toMatchObject({
            floorPrice: 157,
            rebateReserve: 7,
            rebateRefs: [{ number: '12', ratePercent: 5, uuid: 'u12', kind: 'agreement' as const }],
        });
        expect(details.get('v2')).toMatchObject({ rebateReserve: 0, rebateRefs: [] });
        expect(reserve.unitReserves).toHaveBeenCalledWith(
            ctx,
            [5],
            new Map([
                ['v1', 150],
                ['v2', 150],
            ]),
        );
    });

    it.each([-1, 0.5, NaN])(
        'refuses the floor when the provider returns the reserve %s',
        async bad => {
            const reserve = {
                unitReserves: vi.fn(async () => new Map([['v1', { reserve: bad, refs: [] }]])),
            };
            const svc = make(
                { code: 'p', ceilingMultiplier: 1.5 },
                new Map([['v1', 100]]),
                reserve,
            );
            await expect(svc.forVariants(ctx, ['v1'])).rejects.toThrow(/Rebate reserve/);
        },
    );

    it('withholds the floor (goes to approval) when the rebate reserve cannot be read', async () => {
        const reserve = {
            unitReserves: vi.fn(async () => {
                throw new RebateReserveUnreadableError('goods scope of 1');
            }),
        };
        const svc = make({ code: 'p', ceilingMultiplier: 1.5 }, new Map([['v1', 100]]), reserve);
        const details = await svc.detailsForVariants(ctx, ['v1'], [5]);
        expect(details.get('v1')).toEqual({
            purchasePrice: 100,
            floorPrice: null,
            rebateReserve: 0,
            rebateRefs: [],
        });
        expect((await svc.forVariants(ctx, ['v1'], [5])).size).toBe(0);
    });

    it('has no floor for a variant without a purchase entry', async () => {
        const svc = make({ code: 'p', ceilingMultiplier: 1.5 }, new Map());
        expect((await svc.forVariants(ctx, ['v1'])).size).toBe(0);
    });

    it('has no floor without a purchase type or multiplier', async () => {
        expect((await make(null, new Map([['v1', 1]])).forVariants(ctx, ['v1'])).size).toBe(0);
        const noMult = make({ code: 'p', ceilingMultiplier: null }, new Map([['v1', 1]]));
        expect((await noMult.forVariants(ctx, ['v1'])).size).toBe(0);
    });
});
