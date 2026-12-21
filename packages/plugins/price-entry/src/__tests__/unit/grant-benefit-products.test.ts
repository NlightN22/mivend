import { describe, expect, it } from 'vitest';

import { GrantBenefitService } from '../../grant-benefit.service';

const ctx = {} as never;
const serviceKnowing = (known: number): GrantBenefitService =>
    new GrantBenefitService(
        {
            getRepository: () => ({ count: async () => known }),
        } as never,
        {} as never,
    );

describe('GrantBenefitService.assertProducts', () => {
    it('refuses a product that does not exist, counting each id once', async () => {
        await expect(serviceKnowing(1).assertProducts(ctx, ['1', '1', '99'])).rejects.toThrow(
            /product is unknown/,
        );
        await expect(
            serviceKnowing(2).assertProducts(ctx, ['1', '1', '2']),
        ).resolves.toBeUndefined();
    });

    it('asks nothing without products', async () => {
        await expect(serviceKnowing(0).assertProducts(ctx, [])).resolves.toBeUndefined();
    });
});
