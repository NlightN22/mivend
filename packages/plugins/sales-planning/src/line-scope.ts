import type { PlanLineKind } from './types';

export interface ScopeLine {
    id: number;
    parentLineId: number | null;
    kind: PlanLineKind;
    subjectId: string;
}

export interface LinePlanScope {
    kind: 'own' | 'department' | 'all';
    // ERP ids of the managers whose lines the caller owns; only used by the own scope.
    managerErpIds: ReadonlySet<string>;
}

export interface LineVisibility {
    // The caller may read these lines and change what the rights allow.
    inScope: Set<number>;
    // Ancestors of the lines in scope, readable as totals only.
    ancestors: Set<number>;
}

// A department head or above sees the whole plan the plan list already admitted; a manager only the own subtree.
export function lineVisibility(lines: readonly ScopeLine[], scope: LinePlanScope): LineVisibility {
    const inScope = new Set<number>();
    const ancestors = new Set<number>();
    if (scope.kind !== 'own') {
        for (const line of lines) inScope.add(line.id);
        return { inScope, ancestors };
    }
    const byId = new Map(lines.map(line => [line.id, line]));
    const children = new Map<number, number[]>();
    for (const line of lines) {
        if (line.parentLineId === null) continue;
        children.set(line.parentLineId, [...(children.get(line.parentLineId) ?? []), line.id]);
    }
    const roots = lines.filter(
        line => line.kind === 'manager' && scope.managerErpIds.has(line.subjectId),
    );
    const stack = roots.map(line => line.id);
    while (stack.length > 0) {
        const id = stack.pop() as number;
        if (inScope.has(id)) continue;
        inScope.add(id);
        stack.push(...(children.get(id) ?? []));
    }
    for (const root of roots) {
        let parent = root.parentLineId;
        while (parent !== null && !ancestors.has(parent)) {
            ancestors.add(parent);
            parent = byId.get(parent)?.parentLineId ?? null;
        }
    }
    return { inScope, ancestors };
}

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

// One level of the shown lines: the roots (no parent, or a parent the caller cannot see) or the children of one line.
export function levelOf<T extends { id: number | string; parentLineId: number | null }>(
    shown: readonly T[],
    parentLineId: number | null,
): T[] {
    if (parentLineId !== null) return shown.filter(line => line.parentLineId === parentLineId);
    const ids = new Set(shown.map(line => Number(line.id)));
    return shown.filter(line => line.parentLineId === null || !ids.has(line.parentLineId));
}
