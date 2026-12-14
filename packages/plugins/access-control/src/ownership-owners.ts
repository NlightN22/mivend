import { RequestContext, UserInputError } from '@vendure/core';

import type { AccessScopeService } from './access-scope.service';

// The administrators behind a registry switch: 'mine' is the caller, 'team' adds every subordinate of the reporting
// hierarchy, 'all' (or nothing) adds no condition.
export async function ownershipOwnerIds(
    accessScope: AccessScopeService,
    ctx: RequestContext,
    ownership: string | null | undefined,
): Promise<string[] | null> {
    if (!ownership || ownership === 'all') return null;
    if (ownership === 'team') return accessScope.myTeamAdministratorIds(ctx);
    if (ownership !== 'mine') throw new UserInputError('ownership.UNKNOWN');
    const actor = await accessScope.getActorAdministrator(ctx);
    return actor ? [String(actor.id)] : [];
}
