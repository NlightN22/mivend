import type { ListFilter } from 'shared';

import { NEVER_FIELD, sliceByKey } from './slices/slice-registry';
import { ALL_SLICE_KEY, type CriterionNode, type GroupNode } from './types';

const ALWAYS: ListFilter = { [NEVER_FIELD]: { eq: false } };
const NEVER: ListFilter = { [NEVER_FIELD]: { eq: true } };

export interface CompiledScope {
    include: ListFilter;
    exclude: ListFilter | null;
}

export const plainFilter = (c: CriterionNode): ListFilter => ({
    [c.sliceKey]: { [c.operator]: c.value },
});

// Preview and freeze never let an unknown apply: an unknown value is not included, and counts as excluded.
function pessimistic(c: CriterionNode, stale: ReadonlySet<string>): ListFilter {
    if (c.sliceKey === ALL_SLICE_KEY) return ALWAYS;
    if (stale.has(c.sliceKey) || !sliceByKey(c.sliceKey)) return c.exclude ? ALWAYS : NEVER;
    const plain = plainFilter(c);
    const meaning = sliceByKey(c.sliceKey)?.missingMeaning ?? 'no_match';
    const absent = { [c.sliceKey]: { isNull: true } };
    if (c.exclude) return meaning === 'no_match' ? plain : { _or: [plain, absent] };
    if (meaning === 'match') return { _or: [plain, absent] };
    return meaning === 'unknown' ? { _and: [plain, { [c.sliceKey]: { isNull: false } }] } : plain;
}

function includeGroup(group: GroupNode, stale: ReadonlySet<string>): ListFilter | null {
    const parts = [
        ...group.criteria.filter(c => !c.exclude).map(c => pessimistic(c, stale)),
        ...group.groups.map(g => includeGroup(g, stale)).filter((f): f is ListFilter => f !== null),
    ];
    if (parts.length === 0) return null;
    return group.operator === 'AND' ? { _and: parts } : { _or: parts };
}

function excludes(group: GroupNode, stale: ReadonlySet<string>): ListFilter[] {
    return [
        ...group.criteria.filter(c => c.exclude).map(c => pessimistic(c, stale)),
        ...group.groups.flatMap(g => excludes(g, stale)),
    ];
}

// Exclusion wins: a subject is in when the included tree matches and no excluded criterion does.
export function compileScope(
    root: GroupNode,
    stale: ReadonlySet<string> = new Set(),
): CompiledScope {
    const dropped = excludes(root, stale);
    return {
        include: includeGroup(root, stale) ?? NEVER,
        exclude: dropped.length ? { _or: dropped } : null,
    };
}
