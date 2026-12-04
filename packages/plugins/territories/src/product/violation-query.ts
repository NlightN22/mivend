import type { SelectQueryBuilder } from 'typeorm';
import {
    applyListFilter,
    applyListSort,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';

import { visibilityClause } from '../scope-rules';
import type { TerritoryScope } from '../types';

const V = '"v"';

const FIELDS: Record<string, FieldSpec> = {
    type: { kind: 'string', sql: `${V}."type"`, operators: ['eq', 'notEq', 'in', 'notIn'] },
    status: { kind: 'string', sql: `${V}."status"`, operators: ['eq', 'notEq', 'in', 'notIn'] },
    territoryId: {
        kind: 'string',
        sql: `${V}."territoryId"::text`,
        operators: ['eq', 'notEq', 'in', 'notIn'],
    },
    detectedAt: { kind: 'date', sql: `${V}."detectedAt"` },
};

export const CONFIG: ListQueryConfig = {
    fields: FIELDS,
    sortable: ['detectedAt', 'type', 'productCount'],
    paramPrefix: 'violationFilter',
    defaultSql: `${V}."detectedAt"`,
    tiebreakerSql: `${V}."id"`,
};

export const applyViolationFilter = (
    qb: SelectQueryBuilder<object>,
    filter: ListFilter | undefined,
): void => applyListFilter(CONFIG, qb, filter);

export const applyViolationSort = (
    qb: SelectQueryBuilder<object>,
    sort: ListSort | undefined,
): void => applyListSort(CONFIG, qb, sort);

// A violation is visible to whoever sees the territory it belongs to or the other one it collides with.
export function violationVisibility(
    scope: TerritoryScope,
    today: string,
): { sql: string; params: Record<string, unknown> } | null {
    const clause = visibilityClause(scope, today);
    if (!clause) return null;
    const visible = `(SELECT "t"."id" FROM "territory" "t" WHERE ${clause.sql})`;
    return {
        sql: `(${V}."territoryId" IN ${visible} OR ${V}."otherTerritoryId" IN ${visible})`,
        params: clause.params,
    };
}
