import { todayIso } from './date-rules';
import type { TerritoryScope } from './types';

// Pure and cycle safe: the department itself plus every department below it.
export function departmentSubtree(
    rootErpId: string,
    departments: ReadonlyArray<{ erpId: string; parentErpId: string | null }>,
): string[] {
    const children = new Map<string, string[]>();
    for (const department of departments) {
        if (department.parentErpId === null) continue;
        children.set(department.parentErpId, [
            ...(children.get(department.parentErpId) ?? []),
            department.erpId,
        ]);
    }
    const seen = new Set<string>();
    const stack = [rootErpId];
    while (stack.length > 0) {
        const erpId = stack.pop() as string;
        if (seen.has(erpId)) continue;
        seen.add(erpId);
        stack.push(...(children.get(erpId) ?? []));
    }
    return [...seen];
}

export function canReadTerritory(
    scope: TerritoryScope,
    territory: { departmentErpId: string },
    isAssignee: boolean,
): boolean {
    if (scope.kind === 'all') return true;
    if (scope.kind === 'department') {
        return (scope.departmentErpIds ?? []).includes(territory.departmentErpId);
    }
    return isAssignee;
}

// A manager (own scope) only reads; a head changes the territories of the department subtree.
export function canWriteTerritory(
    scope: TerritoryScope,
    territory: { departmentErpId: string },
): boolean {
    if (scope.kind === 'all') return true;
    if (scope.kind === 'department') {
        return (scope.departmentErpIds ?? []).includes(territory.departmentErpId);
    }
    return false;
}

// Fixed SQL over the alias "t" (territory) and the open assignee record.
export function visibilityClause(
    scope: TerritoryScope,
    today: string = todayIso(),
): {
    sql: string;
    params: Record<string, unknown>;
} | null {
    if (scope.kind === 'all') return null;
    if (scope.kind === 'department') {
        const ids = scope.departmentErpIds ?? [];
        return ids.length
            ? {
                  sql: '"t"."departmentErpId" IN (:...scopeDepartments)',
                  params: { scopeDepartments: ids },
              }
            : { sql: '1 = 0', params: {} };
    }
    if (scope.administratorId === null) return { sql: '1 = 0', params: {} };
    return {
        sql: `EXISTS (SELECT 1 FROM "territory_assignee" "sa" WHERE "sa"."territoryId" = "t"."id"
            AND "sa"."validFrom" <= :scopeToday AND ("sa"."validTo" IS NULL OR "sa"."validTo" > :scopeToday)
            AND "sa"."administratorId" = :scopeAdministrator)`,
        params: { scopeAdministrator: scope.administratorId, scopeToday: today },
    };
}
