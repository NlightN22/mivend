import type { RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';

import {
    chunkIds,
    ORGANIZATIONS_PER_CALL,
    OrganizationSplitService,
    overGroups,
} from '../../order-slices/organization-split.service';

const ctx = {} as RequestContext;
const serviceOf = (erpIds: string[]): OrganizationSplitService =>
    new OrganizationSplitService({
        getRepository: () => ({ find: async () => erpIds.map(erpId => ({ erpId })) }),
    } as never);

describe('OrganizationSplitService', () => {
    it('keeps named organizations as one group', async () => {
        expect(await serviceOf(['a', 'b']).groups(ctx, ['x', 'y'])).toEqual([['x', 'y']]);
    });

    it('splits all organizations of the database into small groups', async () => {
        const ids = Array.from({ length: ORGANIZATIONS_PER_CALL * 2 + 1 }, (_, i) => `o${i}`);
        const groups = await serviceOf(ids).groups(ctx, []);
        expect(groups).toHaveLength(3);
        expect(groups.flat()).toEqual(ids);
    });

    it('falls back to one unrestricted group when there are no organizations', async () => {
        expect(await serviceOf([]).groups(ctx, [])).toEqual([[]]);
    });
});

describe('chunkIds and overGroups', () => {
    it('chunks by size', () => {
        expect(chunkIds(['a', 'b', 'c'], 2)).toEqual([['a', 'b'], ['c']]);
    });

    it('concatenates the parts in order and stops at the first error', async () => {
        const call = vi.fn(async (ids: string[]) => ids.map(id => `r${id}`));
        expect(await overGroups([['a'], ['b', 'c']], call)).toEqual(['ra', 'rb', 'rc']);
        const failing = vi.fn(async (ids: string[]) => {
            if (ids[0] === 'b') throw new Error('boom');
            return ids;
        });
        await expect(overGroups([['a'], ['b'], ['c']], failing)).rejects.toThrow('boom');
        expect(failing).toHaveBeenCalledTimes(2);
    });
});
