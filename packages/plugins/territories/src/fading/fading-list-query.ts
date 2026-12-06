import { applyListFilter } from 'shared';
import type { FieldSpec, ListFilter, ListQueryConfig } from 'shared';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

const TEXT = ['eq', 'notEq', 'contains', 'notContains', 'in', 'notIn'] as const;
const CHOICE = ['eq', 'notEq', 'in', 'notIn'] as const;

export const OPEN_ASSIGNEE_SQL = `(SELECT sa."administratorId" FROM "territory_assignee" sa
    WHERE sa."territoryId" = t."id" AND sa."validFrom" <= :fadingToday
      AND (sa."validTo" IS NULL OR sa."validTo" > :fadingToday)
    ORDER BY sa."validFrom" DESC LIMIT 1)`;

const lowered = (column: string): FieldSpec => ({
    kind: 'string',
    sql: `lower(NULLIF(${column}, ''))`,
    normalize: v => v.toLowerCase(),
    operators: TEXT,
});

// The only fields a client may filter by over the member rows aliased t (territory) and c (customer).
export const FADING_FILTER: ListQueryConfig = {
    fields: {
        shortName: {
            ...lowered('c."shortName"'),
            group: { sql: `NULLIF(c."erpGroupLabel", '')` },
        },
        territoryName: lowered('t."name"'),
        assigneeId: { kind: 'string', sql: OPEN_ASSIGNEE_SQL, operators: CHOICE },
    },
    sortable: [],
    paramPrefix: 'fading',
    defaultSql: 'c."shortName"',
    tiebreakerSql: 'c."id"',
    limits: { maxConditions: 20, maxValues: 1000, maxTextLength: 200 },
};

export const applyFadingFilter = <E extends ObjectLiteral>(
    qb: SelectQueryBuilder<E>,
    filter: ListFilter | undefined,
): void => applyListFilter(FADING_FILTER, qb, filter);
