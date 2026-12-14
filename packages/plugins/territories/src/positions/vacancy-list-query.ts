import { applyListFilter, type ListFilter, type ListQueryConfig } from 'shared';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

// The only fields a client may filter the vacancy worklist by (over the position "sp" and its territory "t").
const CONFIG: ListQueryConfig = {
    fields: {
        positionName: { kind: 'string', sql: '"sp"."name"' },
        headId: {
            kind: 'string',
            sql: '"t"."headAdministratorId"',
            operators: ['eq', 'notEq', 'in', 'notIn'],
        },
    },
    sortable: [],
    paramPrefix: 'vacancyFilter',
    defaultSql: '"sp"."name"',
    tiebreakerSql: '"sp"."id"',
};

export function applyVacancyFilter(
    qb: SelectQueryBuilder<ObjectLiteral>,
    filter: ListFilter | undefined,
): void {
    applyListFilter(CONFIG, qb, filter);
}
