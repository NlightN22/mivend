import type { PlanLineKind, PlanPartKind, PlanPartStatus } from './types';

export interface PartLine {
    id: number;
    parentLineId: number | null;
    kind: PlanLineKind;
    subjectId?: string;
    metric?: string;
}

export const toPartLine = (line: {
    id?: unknown;
    parentLineId: number | null;
    kind: PlanLineKind;
    subjectId: string;
    metric?: string;
}): PartLine => ({
    id: line.id as number,
    parentLineId: line.parentLineId,
    kind: line.kind,
    subjectId: line.subjectId,
    metric: line.metric,
});

export type SubmitBlock =
    | 'NOT_ANCHOR'
    | 'NOT_OWNER'
    | 'NOT_DRAFT'
    | 'SUBMITTED'
    | 'APPROVED'
    | 'EMPTY'
    | 'NO_TOTAL'
    | 'KPI_NOT_APPROVABLE'
    | 'CHILDREN_NOT_APPROVED';

export const partKindOf = (kind: PlanLineKind): PlanPartKind | null =>
    kind === 'partner' ? null : kind;

// One part covers several lines: all KPIs of a company, or a whole distribution plan; anchored at the first line.
const groupKey = (line: PartLine): string | null => {
    if (line.kind === 'distribution') return line.kind;
    return line.kind === 'company' && line.subjectId !== undefined
        ? `company:${line.subjectId}`
        : null;
};

export function sharedAnchors(lines: readonly PartLine[]): Map<number, number> {
    const first = new Map<string, number>();
    const anchors = new Map<number, number>();
    for (const line of [...lines].sort((a, b) => a.id - b.id)) {
        const key = groupKey(line);
        if (key === null) continue;
        const anchor = first.get(key) ?? line.id;
        first.set(key, anchor);
        anchors.set(line.id, anchor);
    }
    return anchors;
}

function childrenOf(lines: readonly PartLine[]): Map<number, number[]> {
    const children = new Map<number, number[]>();
    for (const line of lines) {
        if (line.parentLineId === null) continue;
        children.set(line.parentLineId, [...(children.get(line.parentLineId) ?? []), line.id]);
    }
    return children;
}

export function subtree(
    lines: readonly PartLine[],
    rootId: number,
    withSelf: boolean,
): Set<number> {
    const children = childrenOf(lines);
    const seen = new Set<number>();
    const stack = withSelf ? [rootId] : [...(children.get(rootId) ?? [])];
    while (stack.length > 0) {
        const id = stack.pop() as number;
        if (seen.has(id)) continue;
        seen.add(id);
        stack.push(...(children.get(id) ?? []));
    }
    return seen;
}

// Lines of a submitted or an approved part, the anchor included, cannot be edited; a returned part unlocks its own.
export function lockedLines(
    lines: readonly PartLine[],
    parts: ReadonlyArray<{ anchorLineId: number; status: PlanPartStatus }>,
): Set<number> {
    const locked = new Set<number>();
    const shared = sharedAnchors(lines);
    for (const part of parts) {
        if (part.status !== 'submitted' && part.status !== 'approved') continue;
        for (const id of subtree(lines, part.anchorLineId, true)) locked.add(id);
        for (const [id, anchor] of shared) if (anchor === part.anchorLineId) locked.add(id);
    }
    return locked;
}

export interface SubmitInput {
    lines: readonly PartLine[];
    anchorLineId: number;
    owned: boolean;
    versionIsDraft: boolean;
    // False: a money KPI without a fact source the approval contract totals.
    approvable?: boolean;
    statusOf: (lineId: number) => PlanPartStatus | null;
    // Metrics whose KPI has no lower level: the line itself is the content of its part.
    noLowerLevel?: ReadonlySet<string>;
}

// A part goes up only when everything it contains has gone up before it: the parts below are approved, or have no content.
export function submitBlock(input: SubmitInput): SubmitBlock | null {
    const anchor = input.lines.find(line => line.id === input.anchorLineId);
    if (!anchor || partKindOf(anchor.kind) === null) return 'NOT_ANCHOR';
    if (!input.owned) return 'NOT_OWNER';
    if (!input.versionIsDraft) return 'NOT_DRAFT';
    const own = input.statusOf(anchor.id);
    if (own === 'submitted') return 'SUBMITTED';
    if (own === 'approved') return 'APPROVED';
    if (input.approvable === false) return 'KPI_NOT_APPROVABLE';
    // A company or distribution line is itself the content: nothing is planned below it.
    if (groupKey(anchor) !== null) return null;
    const below = subtree(input.lines, anchor.id, false);
    if (below.size === 0) {
        return anchor.metric !== undefined && input.noLowerLevel?.has(anchor.metric)
            ? null
            : 'EMPTY';
    }
    for (const line of input.lines) {
        if (!below.has(line.id) || partKindOf(line.kind) === null) continue;
        const hasContent = subtree(input.lines, line.id, false).size > 0;
        if (hasContent && input.statusOf(line.id) !== 'approved') return 'CHILDREN_NOT_APPROVED';
    }
    return null;
}
