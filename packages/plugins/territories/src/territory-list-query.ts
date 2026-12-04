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
    name: { kind: 'string', sql: `${T}."name"` },
    departmentErpId: { kind: 'string', sql: `${T}."departmentErpId"` },
    channelId: {
        kind: 'string',
        sql: `${T}."channelId"::text`,
        operators: ['eq', 'notEq', 'in', 'notIn'],
    },
    channelName: {
        kind: 'string',
        sql: `(SELECT "sc"."name" FROM "sales_channel" "sc" WHERE "sc"."id" = ${T}."channelId")`,
    },
    status: { kind: 'string', sql: `${T}."status"`, operators: ['eq', 'notEq', 'in', 'notIn'] },
    type: { kind: 'string', sql: `${T}."type"`, operators: ['eq', 'notEq', 'in', 'notIn'] },
    assigneeId: {
        kind: 'string',
        sql: `(SELECT "fa"."administratorId" FROM "territory_assignee" "fa"
            WHERE "fa"."territoryId" = ${T}."id" AND "fa"."validFrom" <= '${today}'::date
            AND ("fa"."validTo" IS NULL OR "fa"."validTo" > '${today}'::date))`,
        operators: ['eq', 'notEq', 'in', 'notIn'],
    },
    headId: {
        kind: 'string',
        sql: `${T}."headAdministratorId"`,
        operators: ['eq', 'notEq', 'in', 'notIn'],
    },
    createdAt: { kind: 'date', sql: `${T}."createdAt"` },
});

export const configFor = (today: string): ListQueryConfig => ({
    fields: fieldsFor(today),
    sortable: ['name', 'channelName', 'status', 'createdAt'],
    paramPrefix: 'territoryFilter',
    defaultSql: `${T}."name"`,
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
