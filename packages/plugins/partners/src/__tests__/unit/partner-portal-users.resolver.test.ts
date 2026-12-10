import { describe, expect, it, vi } from 'vitest';
import { ForbiddenError, type RequestContext } from '@vendure/core';

import { PartnerPortalUsersResolver } from '../../partner-portal-users.resolver';

const ctxWith = (granted: boolean): RequestContext =>
    ({ userHasPermissions: () => granted }) as unknown as RequestContext;

describe('partnerPortalUsers permission', () => {
    it('refuses a caller who reads partners but cannot manage portal access', () => {
        const list = vi.fn();
        const resolver = new PartnerPortalUsersResolver({ list } as never);
        expect(() => resolver.partnerPortalUsers(ctxWith(false), { partnerId: '1' })).toThrow(
            ForbiddenError,
        );
        expect(list).not.toHaveBeenCalled();
    });

    it('reads for a caller holding both permissions', async () => {
        const list = vi.fn().mockResolvedValue({ items: [], totalItems: 0 });
        const resolver = new PartnerPortalUsersResolver({ list } as never);
        await resolver.partnerPortalUsers(ctxWith(true), { partnerId: '7', take: 5 });
        expect(list).toHaveBeenCalledWith(expect.anything(), 7, { partnerId: '7', take: 5 });
    });
});
