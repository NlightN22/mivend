import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { MarketingActivityPriceTypesResolver } from '../../marketing-activity-price-types.resolver';
import type { MarketingActivityView } from '../../marketing-activity.types';

const ctx = {} as RequestContext;
const activity = { registryEntryId: 1, priceTypeCode: 'a' } as unknown as MarketingActivityView;

function resolver(allowed: string[], payloadTypes: string[] | null) {
    const connection = {
        getRepository: (_c: unknown, entity: { name: string }) => ({
            findOne: async () =>
                entity.name === 'DiscountRegistryEntry'
                    ? { grantRequestId: '5' }
                    : payloadTypes && {
                          payload: { priceTypeCode: 'a', priceTypeCodes: payloadTypes },
                      },
        }),
    };
    const access = { allowedCodes: async () => allowed };
    return new MarketingActivityPriceTypesResolver(connection as never, access as never);
}

describe('priceTypeCodes of an activity', () => {
    it('gives a reader only the types the reader may see', async () => {
        const codes = await resolver(['a', 'c'], ['a', 'b', 'c']).priceTypeCodes(ctx, activity);
        expect(codes).toEqual(['a', 'c']);
        expect(codes).not.toContain('b');
    });

    it('gives all types to a reader who may see them all', async () => {
        expect(
            await resolver(['a', 'b', 'c'], ['a', 'b', 'c']).priceTypeCodes(ctx, activity),
        ).toEqual(['a', 'b', 'c']);
    });

    it('falls back to the first type, still filtered, when no payload is found', async () => {
        expect(await resolver(['a'], null).priceTypeCodes(ctx, activity)).toEqual(['a']);
        expect(await resolver([], null).priceTypeCodes(ctx, activity)).toEqual([]);
    });
});
