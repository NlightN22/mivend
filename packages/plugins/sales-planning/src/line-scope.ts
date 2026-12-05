import type { PlanLineKind } from './types';

export interface ScopeLine {
    id: number;
    parentLineId: number | null;
    kind: PlanLineKind;
    subjectId: string;
}

// Who is asking and how they stand to one plan: the salesPlan scope resolved against the plan row.
export interface PlanAccess {
    kind: 'own' | 'department' | 'all';
    // ERP ids whose head and manager lines the caller may read: the caller plus granted managers.
    readErpIds: ReadonlySet<string>;
    // The caller's own ERP id; only lines carrying it are the caller's to change.
    writeErpId: string | null;
    // The caller's department and the ones below it, ERP ids; null for the whole company.
    departmentErpIds: ReadonlySet<string> | null;
    rootDepartmentErpId: string | null;
    planDepartmentErpId: string;
    isOwner: boolean;
}

export interface LineAccess {
    // Own lines and everything below them; nothing above is ever shown.
    visible: Set<number>;
    // Lines the caller answers for and submits the parts of; new child lines go under these and below.
    owned: Set<number>;
    // Lines whose amounts the caller may change: strictly below an owned line, the top line for the plan owner.
    writable: Set<number>;
    // Lines the caller may propose an amount on: the lines of the own and everything below; the company-wide scope: any.
    proposable: Set<number>;
    // Lines the caller may add children under or remove below: owned lines and everything below.
    attachable: Set<number>;
    wholePlanWrite: boolean;
}

// The owner and the company-wide scope see the whole plan, and so does the head of a parent department.
export function readsWholePlan(access: PlanAccess): boolean {
    if (access.kind === 'all' || access.isOwner) return true;
    return (
        access.kind === 'department' &&
        access.departmentErpIds?.has(access.planDepartmentErpId) === true &&
        access.planDepartmentErpId !== access.rootDepartmentErpId
    );
}

export function writesWholePlan(access: PlanAccess): boolean {
    return access.kind === 'all' || access.isOwner;
}

function descendants(
    from: readonly number[],
    children: ReadonlyMap<number, number[]>,
    withSelf: boolean,
): Set<number> {
    const seen = new Set<number>();
    const stack = withSelf ? [...from] : from.flatMap(id => children.get(id) ?? []);
    while (stack.length > 0) {
        const id = stack.pop() as number;
        if (seen.has(id)) continue;
        seen.add(id);
        stack.push(...(children.get(id) ?? []));
    }
    return seen;
}

export function lineAccess(lines: readonly ScopeLine[], access: PlanAccess): LineAccess {
    const children = new Map<number, number[]>();
    for (const line of lines) {
        if (line.parentLineId === null) continue;
        children.set(line.parentLineId, [...(children.get(line.parentLineId) ?? []), line.id]);
    }
    const tops = lines.filter(line => line.parentLineId === null).map(line => line.id);
    const wholeWrite = writesWholePlan(access);
    const reads = (line: ScopeLine): boolean =>
        (line.kind === 'head' || line.kind === 'manager') && access.readErpIds.has(line.subjectId);
    const mine = (line: ScopeLine): boolean =>
        (line.kind === 'head' || line.kind === 'manager') && line.subjectId === access.writeErpId;
    const headed = (line: ScopeLine): boolean =>
        access.kind === 'department' &&
        line.kind === 'department' &&
        line.parentLineId !== null &&
        line.subjectId === access.rootDepartmentErpId;
    const anchors = readsWholePlan(access)
        ? tops
        : lines.filter(line => reads(line) || headed(line)).map(line => line.id);
    const own = lines.filter(line => mine(line) || headed(line)).map(line => line.id);
    // The plan owner keeps the own head or manager line: a territory plan's head is both.
    const owned = new Set(wholeWrite ? [...tops, ...own] : own);
    const below = descendants([...owned], children, false);
    const ownBelow = descendants(own, children, false);
    return {
        visible: descendants(anchors, children, true),
        owned,
        writable: new Set([...below, ...(wholeWrite ? tops : [])]),
        proposable:
            access.kind === 'all'
                ? new Set(lines.map(line => line.id))
                : new Set([...own, ...ownBelow]),
        attachable: new Set([...owned, ...below]),
        wholePlanWrite: wholeWrite,
    };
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

// One level of the visible lines: the roots (no parent, or a parent the caller cannot see) or the children of one line.
export function levelOf<T extends { id: number | string; parentLineId: number | null }>(
    shown: readonly T[],
    parentLineId: number | null,
): T[] {
    const ids = new Set(shown.map(line => Number(line.id)));
    // A parent the caller cannot see answers like a missing line: nothing, not even its visible children.
    if (parentLineId !== null) {
        return ids.has(parentLineId)
            ? shown.filter(line => line.parentLineId === parentLineId)
            : [];
    }
    return shown.filter(line => line.parentLineId === null || !ids.has(line.parentLineId));
}
