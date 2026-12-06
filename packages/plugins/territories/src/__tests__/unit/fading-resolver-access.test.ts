import { ForbiddenError, PERMISSIONS_METADATA_KEY } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { describe, expect, it, vi } from 'vitest';

import { FadingResolver } from '../../fading/fading.resolver';

const asks = (...rights: string[]): RequestContext =>
    ({ userHasPermissions: (needed: string[]) => needed.every(r => rights.includes(r)) }) as never;
const READ_ANALYTICS = CustomPermission.ReadAnalytics.Permission;
const READ_TERRITORIES = CustomPermission.ReadTerritories.Permission;

describe('fadingCustomers rights', () => {
    it('is refused by the guard unless the caller reads territories', () => {
        expect(
            Reflect.getMetadata(PERMISSIONS_METADATA_KEY, FadingResolver.prototype.fadingCustomers),
        ).toEqual([READ_TERRITORIES]);
    });

    it('answers Forbidden to a caller who reads territories but not analytics, without reading', () => {
        const list = vi.fn();
        const resolver = new FadingResolver({ list } as never);
        expect(() => resolver.fadingCustomers(asks(READ_TERRITORIES), {})).toThrow(ForbiddenError);
        expect(list).not.toHaveBeenCalled();
    });

    it('reads for a caller who holds both', async () => {
        const list = vi.fn().mockResolvedValue({ outcome: 'OK' });
        const resolver = new FadingResolver({ list } as never);
        const ctx = asks(READ_TERRITORIES, READ_ANALYTICS);
        await expect(resolver.fadingCustomers(ctx, { options: { take: 5 } })).resolves.toEqual({
            outcome: 'OK',
        });
        expect(list).toHaveBeenCalledWith(ctx, { take: 5 });
    });
});
