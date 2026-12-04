import {
    applyListFilter,
    applyListSort,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import { storedRangeCte, uncoveredCtes } from './control-uncovered-sql';

export const TODAY = 'ucToday';
export const TEAM = 'ucTeam';

// One row per controlled customer and channel with its uncovered count, over the named parameters TODAY and TEAM.
export const customersSql = (): string =>
    `WITH ${storedRangeCte(`:${TODAY}`, null)}, ${uncoveredCtes({
        todayRef: `:${TODAY}`,
        teamRef: `:${TEAM}`,
        channelRef: null,
        counterpartyRef: null,
    })}
     SELECT unc."counterpartyId", unc.name, unc."channelId", ch."name" AS "channelName", unc.uncovered::int AS uncovered
     FROM unc JOIN sales_channel ch ON ch.id = unc."channelId"`;

// The only fields a client may filter or sort by over the derived rows aliased "u".
const FIELDS: Record<string, FieldSpec> = {
    name: { kind: 'string', sql: 'u.name' },
    channelId: {
        kind: 'string',
        sql: 'u."channelId"::text',
        operators: ['eq', 'notEq', 'in', 'notIn'],
    },
    channelName: { kind: 'string', sql: 'u."channelName"' },
    uncovered: { kind: 'number', sql: 'u.uncovered' },
};

export const CONFIG: ListQueryConfig = {
    fields: FIELDS,
    sortable: ['name', 'uncovered'],
    paramPrefix: 'uncoveredFilter',
    defaultSql: 'u.uncovered',
    tiebreakerSql: 'u."counterpartyId"',
};

export function applyUncoveredFilter<E extends object>(
    qb: SelectQueryBuilder<E>,
    filter: ListFilter | undefined,
): void {
    applyListFilter(CONFIG, qb, filter);
}

export function applyUncoveredSort<E extends object>(
    qb: SelectQueryBuilder<E>,
    sort: ListSort | undefined,
): void {
    applyListSort(CONFIG, qb, sort);
}
