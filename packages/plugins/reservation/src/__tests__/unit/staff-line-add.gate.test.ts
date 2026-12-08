import { describe, expect, it } from 'vitest';

import { gateWith } from './staff-line-gate.helper';

const ctx = {} as never;
const both = { sku: 'A-1', hasCustomerPrice: true, hasOrganization: true };

describe('StaffLineAddGate', () => {
    it('lets an article with a price and an organization through', async () => {
        await expect(gateWith().assertAllowed(ctx, both)).resolves.toBeUndefined();
    });

    it('refuses by default an article with no customer price', async () => {
        await expect(
            gateWith().assertAllowed(ctx, { ...both, hasCustomerPrice: false }),
        ).rejects.toThrow('A-1 has no price for this customer and cannot be added');
    });

    it('refuses by default an article with no seller organization', async () => {
        await expect(
            gateWith().assertAllowed(ctx, { ...both, hasOrganization: false }),
        ).rejects.toThrow('A-1 has no seller organization and cannot be added');
    });

    it('lets both through when the policy is softened to warn, with no code change', async () => {
        await expect(
            gateWith('warn').assertAllowed(ctx, {
                sku: 'A-1',
                hasCustomerPrice: false,
                hasOrganization: false,
            }),
        ).resolves.toBeUndefined();
    });
});
