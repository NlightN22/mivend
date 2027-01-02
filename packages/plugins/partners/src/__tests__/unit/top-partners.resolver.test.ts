import { ForbiddenError, type RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';

import { TopPartnersResolver } from '../../top-partners/top-partners.resolver';

const ctxWith = (granted: boolean): RequestContext =>
    ({ userHasPermissions: () => granted }) as unknown as RequestContext;
const input = { from: new Date('2026-02-01T00:00:00Z'), to: new Date('2027-02-01T00:00:00Z') };

describe('ownTopPartners permission', () => {
    it('refuses a caller without the partner right before reading', () => {
        const query = vi.fn();
        const resolver = new TopPartnersResolver({ query } as never);
        expect(() => resolver.ownTopPartners(ctxWith(false), input)).toThrow(ForbiddenError);
        expect(query).not.toHaveBeenCalled();
    });

    it('reads for a caller with the partner right', async () => {
        const query = vi.fn().mockResolvedValue({ state: 'OK' });
        const resolver = new TopPartnersResolver({ query } as never);
        await resolver.ownTopPartners(ctxWith(true), input);
        expect(query).toHaveBeenCalledWith(expect.anything(), input);
    });
});
