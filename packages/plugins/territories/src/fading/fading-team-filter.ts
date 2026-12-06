import type { RequestContext } from '@vendure/core';
import type { ReportingHierarchyService } from '@mivend/plugin-access-control';
import type { ListFilter } from 'shared';

const OPERATORS = ['eq', 'notEq', 'in', 'notIn'] as const;
const asList = (value: unknown): string[] =>
    (Array.isArray(value) ? value : [value]).filter(v => typeof v === 'string');

// A chosen responsible person stands for the person and everybody reporting to them, at any depth.
export async function withTeams(
    ctx: RequestContext,
    hierarchy: Pick<ReportingHierarchyService, 'team'>,
    filter: ListFilter | undefined,
): Promise<ListFilter | undefined> {
    if (!filter) return filter;
    const out: ListFilter = { ...filter };
    for (const key of ['_and', '_or'] as const) {
        const parts = filter[key];
        if (parts)
            out[key] = (await Promise.all(
                parts.map(p => withTeams(ctx, hierarchy, p)),
            )) as ListFilter[];
    }
    const picked = filter.assigneeId as Record<string, unknown> | undefined;
    if (!picked) return out;
    const expanded: Record<string, unknown> = { ...picked };
    for (const op of OPERATORS) {
        if (picked[op] === undefined || picked[op] === null) continue;
        const ids = new Set<string>();
        for (const id of asList(picked[op])) {
            for (const member of (await hierarchy.team(ctx, id)).administratorIds) ids.add(member);
            ids.add(id);
        }
        expanded[op === 'eq' ? 'in' : op === 'notEq' ? 'notIn' : op] = [...ids];
        if (op === 'eq' || op === 'notEq') delete expanded[op];
    }
    out.assigneeId = expanded;
    return out;
}
