import {
    applyListFilter,
    applyListSort,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';
import type { SelectQueryBuilder } from 'typeorm';
import type { Counterparty } from '@mivend/plugin-counterparty';

export const OPEN_MEMBER_SQL = (alias: string, channelParam: string, todayParam: string): string =>
    `EXISTS (SELECT 1 FROM "territory_member" "${alias}" WHERE "${alias}"."counterpartyId" = c.id
        AND "${alias}"."channelId" = ${channelParam} AND ("${alias}"."validTo" IS NULL OR "${alias}"."validTo" > ${todayParam}))`;

// The day the counterparty was last covered, or created: the clock of the grace period (joined once, see unassignedBase).
export const SINCE_SQL = `GREATEST(c."createdAt"::date, COALESCE("lm"."lastTo", DATE '1970-01-01'))`;

const fieldsFor = (today: string): Record<string, FieldSpec> => ({
    name: { kind: 'string', sql: 'c."shortName"', containsAlsoSql: 'c."erpId"' },
    departmentErpId: { kind: 'string', sql: 'c."departmentId"' },
    daysWithout: {
        kind: 'number',
        sql: `('${today}'::date - ${SINCE_SQL})`,
    },
});

const configFor = (today: string): ListQueryConfig => ({
    fields: fieldsFor(today),
    sortable: ['name', 'departmentErpId', 'daysWithout'],
    paramPrefix: 'unassignedFilter',
    defaultSql: `('${today}'::date - ${SINCE_SQL})`,
    tiebreakerSql: 'c.id',
});

// Active counterparties with no current record in the channel, limited to the given departments (null = all).
export function unassignedBase(
    qb: SelectQueryBuilder<Counterparty>,
    channelId: number,
    today: string,
    departmentErpIds: string[] | null,
): SelectQueryBuilder<Counterparty> {
    qb.leftJoin(
        `(SELECT "counterpartyId", MAX("validTo") AS "lastTo" FROM "territory_member"
          WHERE "channelId" = ${Math.trunc(channelId)} GROUP BY "counterpartyId")`,
        'lm',
        '"lm"."counterpartyId" = c.id',
    );
    qb.where('c.isActive = true').andWhere(
        `NOT ${OPEN_MEMBER_SQL('om', ':orphanChannel', ':orphanToday')}`,
        { orphanChannel: channelId, orphanToday: today },
    );
    if (departmentErpIds === null) return qb;
    return departmentErpIds.length
        ? qb.andWhere('c."departmentId" IN (:...orphanDepartments)', {
              orphanDepartments: departmentErpIds,
          })
        : qb.andWhere('1 = 0');
}

export function applyUnassignedFilter(
    qb: SelectQueryBuilder<Counterparty>,
    today: string,
    filter: ListFilter | undefined,
): void {
    applyListFilter(configFor(today), qb, filter);
}

export function applyUnassignedSort(
    qb: SelectQueryBuilder<Counterparty>,
    today: string,
    sort: ListSort | undefined,
): void {
    applyListSort(configFor(today), qb, sort);
}

export const daysWithoutSql = (today: string): string => `('${today}'::date - ${SINCE_SQL})`;
