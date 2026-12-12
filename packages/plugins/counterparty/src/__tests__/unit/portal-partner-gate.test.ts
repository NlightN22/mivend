import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { PortalAccessPreconditionError } from '../../portal-access-precondition';
import { PortalPartnerGate } from '../../portal-partner.gate';

const ctx = {} as RequestContext;

describe('PortalPartnerGate', () => {
    it('passes when the source finds a current partner, asking for the lock', async () => {
        const gate = new PortalPartnerGate();
        const hasCurrentPartner = vi.fn(async () => true);
        gate.register({
            hasCurrentPartner,
            currentPartnerSql: () => 'true',
            currentPartners: async () => new Map(),
        });

        await expect(gate.assertHasPartner(ctx, '5')).resolves.toBeUndefined();
        expect(hasCurrentPartner).toHaveBeenCalledWith(ctx, '5', { lock: true });
    });

    it('refuses with the no_partner skip code and reads without a lock for a review', async () => {
        const gate = new PortalPartnerGate();
        const hasCurrentPartner = vi.fn(async () => false);
        gate.register({
            hasCurrentPartner,
            currentPartnerSql: () => 'true',
            currentPartners: async () => new Map(),
        });

        await expect(gate.assertHasPartner(ctx, '5')).rejects.toBeInstanceOf(
            PortalAccessPreconditionError,
        );
        await expect(gate.assertHasPartner(ctx, '5')).rejects.toMatchObject({
            code: 'no_partner',
        });
        expect(await gate.hasPartner(ctx, '5')).toBe(false);
        expect(hasCurrentPartner).toHaveBeenLastCalledWith(ctx, '5', { lock: false });
    });

    it('fails closed when no source is registered', async () => {
        const gate = new PortalPartnerGate();

        await expect(gate.assertHasPartner(ctx, '5')).rejects.toThrow(/not connected/);
        expect(() => gate.hasPartner(ctx, '5')).toThrow(/not connected/);
    });
});
