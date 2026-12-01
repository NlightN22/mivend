import { todayIso } from './date-rules';
import type { TerritoryScope } from './types';

// A head reads a territory led by someone in the own team, or served by someone in it; a manager (own) the served ones.
export function canReadTerritory(
    scope: TerritoryScope,
    territory: { headAdministratorId: string },
    isAssignee: boolean,
): boolean {
    if (scope.kind === 'all') return true;
    if (scope.kind === 'team') {
        return (
            (scope.teamAdministratorIds ?? []).includes(territory.headAdministratorId) || isAssignee
        );
    }
    return isAssignee;
}

// A manager (own scope) only reads; a head changes the territories led by the own team.
export function canWriteTerritory(
    scope: TerritoryScope,
    territory: { headAdministratorId: string },
): boolean {
    if (scope.kind === 'all') return true;
    if (scope.kind === 'team') {
        return (scope.teamAdministratorIds ?? []).includes(territory.headAdministratorId);
    }
    return false;
}

// Whoever creates a territory leads it, so the head must be inside the creator's team.
export function canCreateTerritory(scope: TerritoryScope, headAdministratorId: string): boolean {
    return canWriteTerritory(scope, { headAdministratorId });
}

const OPEN_ASSIGNEE_IN = (
    param: string,
): string => `EXISTS (SELECT 1 FROM "territory_assignee" "sa" WHERE "sa"."territoryId" = "t"."id"
            AND "sa"."validFrom" <= :scopeToday AND ("sa"."validTo" IS NULL OR "sa"."validTo" > :scopeToday)
            AND "sa"."administratorId" IN (${param}))`;

// Fixed SQL over the alias "t" (territory) and the open assignee record.
export function visibilityClause(
    scope: TerritoryScope,
    today: string = todayIso(),
): {
    sql: string;
    params: Record<string, unknown>;
} | null {
    if (scope.kind === 'all') return null;
    if (scope.kind === 'team') {
        const ids = scope.teamAdministratorIds ?? [];
        return ids.length
            ? {
                  sql: `("t"."headAdministratorId" IN (:...scopeTeam) OR ${OPEN_ASSIGNEE_IN(':...scopeTeam')})`,
                  params: { scopeTeam: ids, scopeToday: today },
              }
            : { sql: '1 = 0', params: {} };
    }
    if (scope.administratorId === null) return { sql: '1 = 0', params: {} };
    return {
        sql: OPEN_ASSIGNEE_IN(':scopeAdministrator'),
        params: { scopeAdministrator: scope.administratorId, scopeToday: today },
    };
}
