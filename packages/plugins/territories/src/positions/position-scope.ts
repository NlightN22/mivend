import type { TerritoryScope } from '../types';

// SQL over the alias "sp" (staff_position): a head sees the positions that report to the own team, are held by it
// or serve a territory it leads. Null for the whole company.
export function positionVisibilityClause(
    scope: TerritoryScope,
): { sql: string; params: Record<string, unknown> } | null {
    if (scope.kind === 'all') return null;
    const team = scope.teamAdministratorIds ?? [];
    if (scope.kind !== 'team' || team.length === 0) return { sql: '1 = 0', params: {} };
    return {
        sql: `("sp"."headAdministratorId" IN (:...posTeam)
            OR "sp"."administratorId" IN (:...posTeam)
            OR EXISTS (SELECT 1 FROM "territory_assignee" "pa" JOIN "territory" "pt" ON "pt"."id" = "pa"."territoryId"
                WHERE "pa"."positionId" = "sp"."id" AND "pt"."headAdministratorId" IN (:...posTeam)))`,
        params: { posTeam: team },
    };
}
