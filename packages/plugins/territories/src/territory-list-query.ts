import type { SelectQueryBuilder } from 'typeorm';
import {
    applyListFilter as applyFilter,
    applyListSort as applySort,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';

import type { Territory } from './entities/territory.entity';

const T = '"t"';

// The only fields a client may filter or sort by; the key is the GraphQL field name.
const FIELDS: Record<string, FieldSpec> = {
    code: { kind: 'string', sql: `${T}."code"` },
    name: { kind: 'string', sql: `${T}."name"` },
    departmentErpId: { kind: 'string', sql: `${T}."departmentErpId"` },
    channel: { kind: 'string', sql: `${T}."channel"`, operators: ['eq', 'notEq', 'in', 'notIn'] },
    status: { kind: 'string', sql: `${T}."status"`, operators: ['eq', 'notEq', 'in', 'notIn'] },
    assigneeId: {
        kind: 'string',
        sql: `(SELECT "fa"."administratorId" FROM "territory_assignee" "fa"
            WHERE "fa"."territoryId" = ${T}."id" AND "fa"."validTo" IS NULL)`,
        operators: ['eq', 'notEq', 'in', 'notIn'],
    },
    createdAt: { kind: 'date', sql: `${T}."createdAt"` },
};

const CONFIG: ListQueryConfig = {
    fields: FIELDS,
    sortable: ['code', 'name', 'channel', 'status', 'createdAt'],
    paramPrefix: 'territoryFilter',
    defaultSql: `${T}."code"`,
    tiebreakerSql: `${T}."id"`,
};

export function applyTerritoryFilter(
    qb: SelectQueryBuilder<Territory>,
    filter: ListFilter | undefined,
): void {
    applyFilter(CONFIG, qb, filter);
}

export function applyTerritorySort(
    qb: SelectQueryBuilder<Territory>,
    sort: ListSort | undefined,
): void {
    applySort(CONFIG, qb, sort);
}
