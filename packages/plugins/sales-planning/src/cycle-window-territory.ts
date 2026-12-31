import { EntityNotFoundError, ForbiddenError, type RequestContext } from '@vendure/core';
import type { TerritoryReadService } from '@mivend/plugin-territories';

import type { PlanScope } from './sales-plan-scope.service';

// The rule that lets a caller plan for a territory: the company-wide scope, or the territory head in the caller's reporting team.
export async function assertMayPlanTerritory(
    territories: TerritoryReadService,
    ctx: RequestContext,
    scope: PlanScope,
    territoryId: number,
): Promise<void> {
    const territory = await territories.getUnscoped(ctx, territoryId);
    if (!territory) throw new EntityNotFoundError('Territory', String(territoryId));
    if (scope.kind === 'own') throw new ForbiddenError();
    if (scope.kind === 'all') return;
    if (
        territory.headAdministratorId === undefined ||
        !scope.teamAdministratorIds.includes(territory.headAdministratorId)
    ) {
        throw new ForbiddenError();
    }
}
