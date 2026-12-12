import { RequestContext } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

import type { Connection } from './scope-db';
import { MAX_GROUPS, type GroupNode } from './types';

interface FlatGroup {
    index: number;
    parent: number | null;
    operator: string;
    sort: number;
    criteria: GroupNode['criteria'];
}

function flatten(root: GroupNode): FlatGroup[] {
    const out: FlatGroup[] = [];
    const walk = (group: GroupNode, parent: number | null, sort: number): void => {
        const index = out.length;
        out.push({ index, parent, operator: group.operator, sort, criteria: group.criteria });
        group.groups.forEach((child, i) => walk(child, index, i));
    };
    walk(root, null, 0);
    return out;
}

// Replaces the tree in four statements whatever its size: ids first, then all groups, then all criteria.
export async function replaceTree(
    connection: Connection,
    ctx: RequestContext,
    scopeId: number,
    tree: GroupNode,
    versions: ReadonlyMap<string, number>,
): Promise<void> {
    await ctxQuery(connection, ctx, `DELETE FROM scope_criterion WHERE "scopeId" = $1`, [scopeId]);
    await ctxQuery(connection, ctx, `DELETE FROM scope_group WHERE "scopeId" = $1`, [scopeId]);
    const groups = flatten(tree);
    const ids = await ctxQueryBounded<{ id: string }>(
        connection,
        ctx,
        `SELECT nextval(pg_get_serial_sequence('scope_group', 'id'))::text AS id FROM generate_series(1, $1)`,
        [groups.length],
        MAX_GROUPS,
    );
    const idOf = (index: number | null): number | null =>
        index === null ? null : Number(ids[index].id);
    const groupRows = groups.map(g => ({
        id: idOf(g.index),
        parentId: idOf(g.parent),
        operator: g.operator,
        sort: g.sort,
    }));
    await ctxQuery(
        connection,
        ctx,
        `INSERT INTO scope_group (id, "scopeId", "parentId", operator, sort)
         SELECT x.id, $1, x."parentId", x.operator, x.sort
           FROM jsonb_to_recordset($2::jsonb) AS x(id int, "parentId" int, operator text, sort int)`,
        [scopeId, JSON.stringify(groupRows)],
    );
    const criterionRows = groups.flatMap(g =>
        g.criteria.map((c, sort) => ({
            groupId: idOf(g.index),
            sliceKey: c.sliceKey,
            sliceVersion: versions.get(c.sliceKey) ?? 1,
            operator: c.operator,
            valueJson: c.value ?? null,
            exclude: c.exclude,
            sort,
        })),
    );
    await ctxQuery(
        connection,
        ctx,
        `INSERT INTO scope_criterion ("scopeId", "groupId", "sliceKey", "sliceVersion", operator, "valueJson", exclude, sort)
         SELECT $1, x."groupId", x."sliceKey", x."sliceVersion", x.operator, x."valueJson", x.exclude, x.sort
           FROM jsonb_to_recordset($2::jsonb)
             AS x("groupId" int, "sliceKey" text, "sliceVersion" int, operator text, "valueJson" jsonb, exclude boolean, sort int)`,
        [scopeId, JSON.stringify(criterionRows)],
    );
}

export async function appendHistory(
    connection: Connection,
    ctx: RequestContext,
    scopeId: number,
    version: number,
    event: 'saved' | 'frozen' | 'unfrozen',
    snapshot: Record<string, unknown>,
): Promise<void> {
    // A frozen version keeps its member ids, so a past decision stays reproducible after an unfreeze.
    const members =
        event === 'frozen'
            ? `|| jsonb_build_object('memberIds', (SELECT coalesce(jsonb_agg("subjectId" ORDER BY "subjectId"), '[]'::jsonb)
                 FROM scope_frozen_member WHERE "scopeId" = $1))`
            : '';
    await ctxQuery(
        connection,
        ctx,
        `INSERT INTO scope_history ("scopeId", version, event, snapshot, "byUserId")
         VALUES ($1, $2, $3, $4::jsonb ${members}, $5) ON CONFLICT DO NOTHING`,
        [scopeId, version, event, JSON.stringify(snapshot), ctx.activeUserId ?? null],
    );
}
