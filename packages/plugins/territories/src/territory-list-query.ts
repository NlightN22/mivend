import type { SelectQueryBuilder } from 'typeorm';
import {
    applyListFilter as applyFilter,
    applyListSort as applySort,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';

import { todayIso } from './date-rules';
import type { Territory } from './entities/territory.entity';

const T = '"t"';

// The only fields a client may filter or sort by; the key is the GraphQL field name.
// `today` is a server-made YYYY-MM-DD (todayIso), never client input.
const fieldsFor = (today: string): Record<string, FieldSpec> => ({
    code: { kind: 'string', sql: `${T}."code"` },
    name: { kind: 'string', sql: `${T}."name"` },
    departmentErpId: { kind: 'string', sql: `${T}."departmentErpId"` },
    channel: { kind: 'string', sql: `${T}."channel"`, operators: ['eq', 'notEq', 'in', 'notIn'] },
    status: { kind: 'string', sql: `${T}."status"`, operators: ['eq', 'notEq', 'in', 'notIn'] },
    assigneeId: {
        kind: 'string',
        sql: `(SELECT "fa"."administratorId" FROM "territory_assignee" "fa"
            WHERE "fa"."territoryId" = ${T}."id" AND "fa"."validFrom" <= '${today}'::date
            AND ("fa"."validTo" IS NULL OR "fa"."validTo" > '${today}'::date))`,
        operators: ['eq', 'notEq', 'in', 'notIn'],
    },
    createdAt: { kind: 'date', sql: `${T}."createdAt"` },
});

const configFor = (today: string): ListQueryConfig => ({
    fields: fieldsFor(today),
    sortable: ['code', 'name', 'channel', 'status', 'createdAt'],
    paramPrefix: 'territoryFilter',
    defaultSql: `${T}."code"`,
    tiebreakerSql: `${T}."id"`,
});

export function applyTerritoryFilter(
    qb: SelectQueryBuilder<Territory>,
    filter: ListFilter | undefined,
    today: string = todayIso(),
): void {
    applyFilter(configFor(today), qb, filter);
}

export function applyTerritorySort(
    qb: SelectQueryBuilder<Territory>,
    sort: ListSort | undefined,
): void {
    applySort(configFor(todayIso()), qb, sort);
}
