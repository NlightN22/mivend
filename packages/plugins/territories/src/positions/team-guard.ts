import { RequestContext, UserInputError } from '@vendure/core';

import type { AdministratorDirectory } from '../administrator-directory';
import { TerritoryRefusalError } from '../territory-errors';
import type { TerritoryScope } from '../types';

// The person must be the caller or somebody below them in the reporting hierarchy.
export async function assertInTeam(
    directory: AdministratorDirectory,
    ctx: RequestContext,
    scope: TerritoryScope,
    administratorId: string,
): Promise<void> {
    if ((await directory.departmentOf(ctx, administratorId)) === undefined) {
        throw new UserInputError('Unknown administrator');
    }
    if (scope.teamAdministratorIds && !scope.teamAdministratorIds.includes(administratorId)) {
        throw new TerritoryRefusalError('notInTeam');
    }
}

// Only a holder of the assignee right can be responsible for a territory.
export async function assertMayBeAssignee(
    directory: AdministratorDirectory,
    ctx: RequestContext,
    scope: TerritoryScope,
    administratorId: string,
): Promise<void> {
    const found = await directory.candidates(ctx, scope.teamAdministratorIds, administratorId);
    if (found.length === 0) throw new TerritoryRefusalError('cannotBeAssignee');
}
