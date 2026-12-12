import { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { Connection } from './scope-db';
import type { CriterionNode, GroupNode, GroupOperator, ScopeMode, SubjectType } from './types';

export interface StoredScope {
    id: number;
    uuid: string;
    ownerType: string;
    ownerUuid: string;
    purpose: string;
    subjectType: SubjectType;
    mode: ScopeMode;
    frozenAt: Date | null;
    frozenFromVersion: number | null;
    version: number;
    tree: GroupNode;
}

interface GroupRow {
    id: number;
    parentId: number | null;
    operator: GroupOperator;
}
interface CriterionRow extends CriterionNode {
    groupId: number;
}

function buildTree(groups: GroupRow[], criteria: CriterionRow[]): GroupNode {
    const nodes = new Map<number, GroupNode>(
        groups.map(g => [g.id, { operator: g.operator, criteria: [], groups: [] }]),
    );
    for (const c of criteria) {
        const { groupId, ...node } = c;
        nodes.get(groupId)?.criteria.push(node);
    }
    let root: GroupNode | undefined;
    for (const g of groups) {
        const node = nodes.get(g.id) as GroupNode;
        const parent = g.parentId === null ? undefined : nodes.get(g.parentId);
        if (parent) parent.groups.push(node);
        else root = node;
    }
    return root ?? { operator: 'AND', criteria: [], groups: [] };
}

// Header, groups and criteria in one statement: one snapshot, whatever a writer commits meanwhile.
const LOAD = `SELECT s.*,
    coalesce((SELECT json_agg(json_build_object('id', g.id, 'parentId', g."parentId", 'operator', g.operator)
        ORDER BY g.sort, g.id) FROM scope_group g WHERE g."scopeId" = s.id), '[]'::json) AS groups,
    coalesce((SELECT json_agg(json_build_object('groupId', c."groupId", 'sliceKey', c."sliceKey",
        'operator', c.operator, 'value', c."valueJson", 'exclude', c.exclude) ORDER BY c.sort, c.id)
        FROM scope_criterion c WHERE c."scopeId" = s.id), '[]'::json) AS criteria
  FROM applicability_scope s`;

type Row = Record<string, unknown> & { groups: GroupRow[]; criteria: CriterionRow[] };

function toStored(row: Row): StoredScope {
    return {
        id: Number(row.id),
        uuid: String(row.uuid),
        ownerType: String(row.ownerType),
        ownerUuid: String(row.ownerUuid),
        purpose: String(row.purpose),
        subjectType: row.subjectType as SubjectType,
        mode: row.mode as ScopeMode,
        frozenAt: (row.frozenAt as Date | null) ?? null,
        frozenFromVersion: (row.frozenFromVersion as number | null) ?? null,
        version: Number(row.version),
        tree: buildTree(row.groups, row.criteria),
    };
}

export async function loadScopeByUuid(
    connection: Connection,
    ctx: RequestContext,
    uuid: string,
): Promise<StoredScope | null> {
    const [row] = await ctxQuery<Row[]>(connection, ctx, `${LOAD} WHERE s.uuid = $1`, [uuid]);
    return row ? toStored(row) : null;
}

export async function loadScopeByOwner(
    connection: Connection,
    ctx: RequestContext,
    owner: { ownerType: string; ownerUuid: string; purpose: string },
): Promise<StoredScope | null> {
    const [row] = await ctxQuery<Row[]>(
        connection,
        ctx,
        `${LOAD} WHERE s."ownerType" = $1 AND s."ownerUuid" = $2 AND s.purpose = $3`,
        [owner.ownerType, owner.ownerUuid, owner.purpose],
    );
    return row ? toStored(row) : null;
}

export const scopeLockKey = (owner: {
    ownerType: string;
    ownerUuid: string;
    purpose: string;
}): string => `commercial-scope:${owner.ownerType}:${owner.ownerUuid}:${owner.purpose}`;
