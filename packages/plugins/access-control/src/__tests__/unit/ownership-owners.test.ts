import { describe, expect, it } from 'vitest';

import type { AccessScopeService } from '../../access-scope.service';
import { ownershipOwnerIds } from '../../ownership-owners';

const scope = {
    getActorAdministrator: async () => ({ id: '5', name: 'n' }),
    myTeamAdministratorIds: async () => ['5', '6'],
} as unknown as AccessScopeService;
const ctx = {} as never;

describe('ownershipOwnerIds', () => {
    it('adds no condition for all, the caller for mine, the reporting team for team', async () => {
        expect(await ownershipOwnerIds(scope, ctx, undefined)).toBeNull();
        expect(await ownershipOwnerIds(scope, ctx, 'all')).toBeNull();
        expect(await ownershipOwnerIds(scope, ctx, 'mine')).toEqual(['5']);
        expect(await ownershipOwnerIds(scope, ctx, 'team')).toEqual(['5', '6']);
    });

    it('matches nobody without an administrator and refuses an unknown choice', async () => {
        const none = { getActorAdministrator: async () => null } as unknown as AccessScopeService;
        expect(await ownershipOwnerIds(none, ctx, 'mine')).toEqual([]);
        await expect(ownershipOwnerIds(scope, ctx, 'everyone')).rejects.toThrow(
            'ownership.UNKNOWN',
        );
    });
});
