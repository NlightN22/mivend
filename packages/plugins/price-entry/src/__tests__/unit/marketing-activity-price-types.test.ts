import { describe, expect, it, vi } from 'vitest';
import { ForbiddenError, UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

import { MAX_PRICE_TYPES } from '../../ladder-rules';
import { MarketingActivityResolver } from '../../marketing-activity.resolver';
import type { CreateMarketingActivityInput } from '../../marketing-activity.types';

const ctx = {} as RequestContext;

function build(allowed: string[]) {
    const create = vi.fn(async () => ({ id: '1' }));
    const access = {
        assertCodeAllowed: vi.fn(async (_c: unknown, code: string) => {
            if (!allowed.includes(code)) throw new ForbiddenError();
        }),
    };
    const resolver = new MarketingActivityResolver(
        { create } as never,
        access as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
    );
    return { resolver, create, access };
}

const input = (codes: string[]): CreateMarketingActivityInput =>
    ({ priceTypeCode: codes[0], priceTypeCodes: codes }) as CreateMarketingActivityInput;

describe('createMarketingActivity price types', () => {
    it('checks every named type and files once', async () => {
        const { resolver, create, access } = build(['a', 'b']);
        await resolver.createMarketingActivity(ctx, { input: input(['a', 'b']) });
        expect(access.assertCodeAllowed.mock.calls.map(c => c[1])).toEqual(['a', 'b']);
        expect(create).toHaveBeenCalledOnce();
    });

    it('files nothing when one named type is not allowed', async () => {
        const { resolver, create } = build(['a']);
        await expect(
            resolver.createMarketingActivity(ctx, { input: input(['a', 'b']) }),
        ).rejects.toBeInstanceOf(ForbiddenError);
        expect(create).not.toHaveBeenCalled();
    });

    it('refuses more types than a stop can end, before any access check', async () => {
        const codes = Array.from({ length: MAX_PRICE_TYPES + 1 }, (_, i) => `t${i}`);
        const { resolver, create, access } = build(codes);
        await expect(
            resolver.createMarketingActivity(ctx, { input: input(codes) }),
        ).rejects.toBeInstanceOf(UserInputError);
        expect(access.assertCodeAllowed).not.toHaveBeenCalled();
        expect(create).not.toHaveBeenCalled();
    });

    it('accepts exactly the limit', async () => {
        const codes = Array.from({ length: MAX_PRICE_TYPES }, (_, i) => `t${i}`);
        const { resolver, create } = build(codes);
        await resolver.createMarketingActivity(ctx, { input: input(codes) });
        expect(create).toHaveBeenCalledOnce();
    });
});
