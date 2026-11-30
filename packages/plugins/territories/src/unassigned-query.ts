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

// The day the counterparty was last covered, or created: the clock of the grace period.
export const sinceSql = (channelId: number): string =>
    `GREATEST(c."createdAt"::date, COALESCE((SELECT MAX("sm"."validTo") FROM "territory_member" "sm"
        WHERE "sm"."counterpartyId" = c.id AND "sm"."channelId" = ${Math.trunc(channelId)}), DATE '1970-01-01'))`;

const fieldsFor = (channelId: number, today: string): Record<string, FieldSpec> => ({
    name: { kind: 'string', sql: 'c."shortName"', containsAlsoSql: 'c."erpId"' },
    departmentErpId: { kind: 'string', sql: 'c."departmentId"' },
    daysWithout: {
        kind: 'number',
        sql: `('${today}'::date - ${sinceSql(channelId)})`,
    },
});

const configFor = (channelId: number, today: string): ListQueryConfig => ({
    fields: fieldsFor(channelId, today),
    sortable: ['name', 'departmentErpId', 'daysWithout'],
    paramPrefix: 'unassignedFilter',
    defaultSql: `('${today}'::date - ${sinceSql(channelId)})`,
    tiebreakerSql: 'c.id',
});

// Active counterparties with no current record in the channel, limited to the given departments (null = all).
export function unassignedBase(
    qb: SelectQueryBuilder<Counterparty>,
    channelId: number,
    today: string,
    departmentErpIds: string[] | null,
): SelectQueryBuilder<Counterparty> {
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
    channelId: number,
    today: string,
    filter: ListFilter | undefined,
): void {
    applyListFilter(configFor(channelId, today), qb, filter);
}

export function applyUnassignedSort(
    qb: SelectQueryBuilder<Counterparty>,
    channelId: number,
    today: string,
    sort: ListSort | undefined,
): void {
    applyListSort(configFor(channelId, today), qb, sort);
}

export const daysWithoutSql = (channelId: number, today: string): string =>
    `('${today}'::date - ${sinceSql(channelId)})`;
