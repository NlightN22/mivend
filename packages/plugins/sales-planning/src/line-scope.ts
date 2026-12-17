import type { PlanLineKind } from './types';

export interface ScopeLine {
    id: number;
    parentLineId: number | null;
    kind: PlanLineKind;
    subjectId: string;
}

// Who is asking and how they stand to one plan: the salesPlan scope resolved against the plan row.
export interface PlanAccess {
    kind: 'own' | 'team' | 'all';
    // ERP ids whose head and manager lines the caller may read: the caller, granted managers and the reporting team.
    readErpIds: ReadonlySet<string>;
    // The caller's own ERP id; only lines carrying it are the caller's to answer for.
    writeErpId: string | null;
    // The caller and every subordinate at any depth (ERP ids): their lines are the caller's to plan; empty outside the team scope.
    teamErpIds: ReadonlySet<string>;
    // Territory ids whose distribution lines the caller reads; absent means none.
    territoryIds?: ReadonlySet<string>;
    // The plan owner is the caller or in the caller's reporting team.
    ownerInTeam: boolean;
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

// The owner and the company-wide scope see the whole plan, and so does the head of the owner (any depth).
export function readsWholePlan(access: PlanAccess): boolean {
    return (
        access.kind === 'all' || access.isOwner || (access.kind === 'team' && access.ownerInTeam)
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

const isPerson = (line: ScopeLine): boolean => line.kind === 'head' || line.kind === 'manager';

export function lineAccess(lines: readonly ScopeLine[], access: PlanAccess): LineAccess {
    const children = new Map<number, number[]>();
    const byId = new Map(lines.map(line => [line.id, line]));
    for (const line of lines) {
        if (line.parentLineId === null) continue;
        children.set(line.parentLineId, [...(children.get(line.parentLineId) ?? []), line.id]);
    }
    const tops = lines.filter(line => line.parentLineId === null).map(line => line.id);
    const wholeWrite = writesWholePlan(access);
    const reads = (line: ScopeLine): boolean =>
        isPerson(line) && access.readErpIds.has(line.subjectId);
    const mine = (line: ScopeLine): boolean =>
        isPerson(line) && line.subjectId === access.writeErpId;
    const inTeam = (line: ScopeLine): boolean =>
        isPerson(line) && access.teamErpIds.has(line.subjectId);
    // A sub-department line is the caller's when every person planned under it is in the caller's team and one of them is the caller.
    const headed = (line: ScopeLine): boolean => {
        if (access.kind !== 'team' || line.kind !== 'department' || line.parentLineId === null) {
            return false;
        }
        const people = [...descendants([line.id], children, true)]
            .map(id => byId.get(id) as ScopeLine)
            .filter(isPerson);
        return people.length > 0 && people.every(inTeam) && people.some(mine);
    };
    const sees = (line: ScopeLine): boolean =>
        line.kind === 'distribution' &&
        (access.territoryIds?.has(line.subjectId.split(':', 1)[0]) ?? false);
    const anchors = readsWholePlan(access)
        ? tops
        : lines.filter(line => reads(line) || headed(line) || sees(line)).map(line => line.id);
    const own = lines.filter(line => mine(line) || headed(line)).map(line => line.id);
    const team =
        access.kind === 'team'
            ? lines.filter(line => inTeam(line) && !mine(line)).map(line => line.id)
            : [];
    // The plan owner keeps the own head or manager line: a territory plan's head is both.
    const owned = new Set(wholeWrite ? [...tops, ...own] : own);
    const below = descendants([...owned], children, false);
    // A team member's line above the caller's own never makes the caller's own line editable.
    const teamReach = new Set(
        [...descendants(team, children, true)].filter(id => !own.includes(id)),
    );
    return {
        visible: descendants(anchors, children, true),
        owned,
        writable: new Set([...below, ...teamReach, ...(wholeWrite ? tops : [])]),
        proposable:
            access.kind === 'all'
                ? new Set(lines.map(line => line.id))
                : new Set([...own, ...descendants(own, children, false)]),
        attachable: new Set([...owned, ...below, ...teamReach]),
        wholePlanWrite: wholeWrite,
    };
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
