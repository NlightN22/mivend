import {
    applyListFilter,
    applyListSort,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';
import { CONTROLLED_GROUPS_SQL } from './control-closure';
import { derivedMembershipSql } from './partner-territory/derived-membership-sql';
import type { SelectQueryBuilder } from 'typeorm';
import type { Counterparty } from '@mivend/plugin-counterparty';

// Not ended: running or scheduled, as before; the counterparty view derives from the partner member and the dated link.
export const OPEN_MEMBER_SQL = (alias: string, channelParam: string, todayParam: string): string =>
    `EXISTS (SELECT 1 FROM (${derivedMembershipSql()}) "${alias}" WHERE "${alias}"."counterpartyId" = c.id
        AND "${alias}"."channelId" = ${channelParam} AND "${alias}"."kind" = 'primary' AND ("${alias}"."validTo" IS NULL OR "${alias}"."validTo" > ${todayParam}))`;

// A partner linked on the day separates a coverage gap of the partner from a counterparty without a partner.
export const REASON_SQL = (todayParam: string): string =>
    `(CASE WHEN EXISTS (SELECT 1 FROM "partner_counterparty" "rp" WHERE "rp"."counterpartyId" = c.id
        AND "rp"."validFrom" <= ${todayParam}::date AND ("rp"."validTo" IS NULL OR "rp"."validTo" > ${todayParam}::date))
        THEN 'partner-has-no-territory' ELSE 'no-partner' END)`;

// The day the counterparty was last covered, or created: the clock of the grace period (joined once, see unassignedBase).
export const SINCE_SQL = `GREATEST(c."createdAt"::date, COALESCE("lm"."lastTo", DATE '1970-01-01'))`;

const fieldsFor = (today: string): Record<string, FieldSpec> => ({
    name: { kind: 'string', sql: 'c."shortName"', containsAlsoSql: 'c."erpId"' },
    groupName: {
        kind: 'string',
        sql: `(SELECT g."name" FROM "counterparty_group_erp" g WHERE g."erpId" = c."erpGroupLabel")`,
    },
    daysWithout: {
        kind: 'number',
        sql: `('${today}'::date - ${SINCE_SQL})`,
    },
});

export const configFor = (today: string): ListQueryConfig => ({
    fields: fieldsFor(today),
    sortable: ['name', 'groupName', 'daysWithout'],
    paramPrefix: 'unassignedFilter',
    defaultSql: `('${today}'::date - ${SINCE_SQL})`,
    tiebreakerSql: 'c.id',
});

// A pair is watched when the owner listed its group and channel; the group covers its subgroups, and counterparty.erpGroupLabel holds the direct group's ERP id.
export const CONTROLLED_SQL = (channelExpr: string): string =>
    `c."erpGroupLabel" IN (SELECT cg."groupErpId" FROM ${CONTROLLED_GROUPS_SQL} cg WHERE cg."channelId" = ${channelExpr})`;

// Active counterparties of watched groups with no current record in the channel, limited to the counterparties of the given ERP managers (null = all).
export function unassignedBase(
    qb: SelectQueryBuilder<Counterparty>,
    channelId: number,
    today: string,
    managerErpIds: string[] | null,
): SelectQueryBuilder<Counterparty> {
    qb.leftJoin(
        `(SELECT "counterpartyId", MAX("validTo") AS "lastTo" FROM (${derivedMembershipSql()}) d
          WHERE "channelId" = ${Math.trunc(channelId)} AND "kind" = 'primary' GROUP BY "counterpartyId")`,
        'lm',
        '"lm"."counterpartyId" = c.id',
    );
    qb.where('c.isActive = true')
        .andWhere(CONTROLLED_SQL(String(Math.trunc(channelId))))
        .andWhere(`NOT ${OPEN_MEMBER_SQL('om', ':orphanChannel', ':orphanToday')}`, {
            orphanChannel: channelId,
            orphanToday: today,
        });
    if (managerErpIds === null) return qb;
    return managerErpIds.length
        ? qb.andWhere('c."managerErpId" IN (:...orphanManagers)', {
              orphanManagers: managerErpIds,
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
