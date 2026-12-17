import {
    applyListFilter,
    applyListSort,
    partnerOwnerSql,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';
import type { SelectQueryBuilder } from 'typeorm';
import type { Partner } from '@mivend/plugin-partners';
import { CONTROLLED_GROUPS_SQL } from './control-closure';

// Not ended: running or scheduled; the partner member is the one place a territory membership is stored.
export const OPEN_MEMBER_SQL = (channelExpr: string, todayExpr: string): string =>
    `EXISTS (SELECT 1 FROM "partner_territory_member" "om" WHERE "om"."partnerId" = p.id
        AND "om"."channelId" = ${channelExpr} AND "om"."kind" = 'primary' AND ("om"."validTo" IS NULL OR "om"."validTo" > ${todayExpr}))`;

// A partner controlled in a channel: it has an active counterparty today in a watched group of the channel (subgroups included).
export const CONTROLLED_PARTNER_SQL = (channelExpr: string, todayExpr: string): string =>
    `EXISTS (SELECT 1 FROM "partner_counterparty" "cp" JOIN "counterparty" c ON c.id = "cp"."counterpartyId"
        WHERE "cp"."partnerId" = p.id AND "cp"."validFrom" <= ${todayExpr} AND ("cp"."validTo" IS NULL OR "cp"."validTo" > ${todayExpr})
        AND c."isActive" = true AND c."erpGroupLabel" IN
            (SELECT cg."groupErpId" FROM ${CONTROLLED_GROUPS_SQL} cg WHERE cg."channelId" = ${channelExpr}))`;

export const COUNTERPARTIES_SQL = (channelExpr: string, todayExpr: string): string =>
    `(SELECT COUNT(DISTINCT c.id)::int FROM "partner_counterparty" "cp" JOIN "counterparty" c ON c.id = "cp"."counterpartyId"
        WHERE "cp"."partnerId" = p.id AND "cp"."validFrom" <= ${todayExpr} AND ("cp"."validTo" IS NULL OR "cp"."validTo" > ${todayExpr})
        AND c."isActive" = true AND c."erpGroupLabel" IN
            (SELECT cg."groupErpId" FROM ${CONTROLLED_GROUPS_SQL} cg WHERE cg."channelId" = ${channelExpr}))`;

// The day the partner was last covered in the channel, or created: the clock of the grace period (joined once, see unassignedBase).
export const SINCE_SQL = `GREATEST(p."createdAt"::date, COALESCE("lm"."lastTo", DATE '1970-01-01'))`;

const fieldsFor = (today: string, channelId: number): Record<string, FieldSpec> => ({
    name: { kind: 'string', sql: 'p."name"', containsAlsoSql: 'p."number"' },
    counterpartiesCount: {
        kind: 'number',
        sql: COUNTERPARTIES_SQL(String(channelId), `DATE '${today}'`),
    },
    daysWithout: { kind: 'number', sql: `('${today}'::date - ${SINCE_SQL})` },
});

export const configFor = (today: string, channelId: number): ListQueryConfig => ({
    fields: fieldsFor(today, channelId),
    sortable: ['name', 'counterpartiesCount', 'daysWithout'],
    paramPrefix: 'unassignedFilter',
    defaultSql: `('${today}'::date - ${SINCE_SQL})`,
    tiebreakerSql: 'p.id',
});

// Active partners controlled in the channel with no current primary territory there, limited to the partners owned inside the team (null = all).
export function unassignedBase(
    qb: SelectQueryBuilder<Partner>,
    channelId: number,
    today: string,
    teamAdministratorIds: string[] | null,
): SelectQueryBuilder<Partner> {
    const channel = String(Math.trunc(channelId));
    const day = `DATE '${today}'`;
    qb.leftJoin(
        `(SELECT "partnerId", MAX("validTo") AS "lastTo" FROM "partner_territory_member"
          WHERE "channelId" = ${channel} AND "kind" = 'primary' GROUP BY "partnerId")`,
        'lm',
        '"lm"."partnerId" = p.id',
    );
    qb.where(`p."status" = 'active'`)
        .andWhere('p."retiredIntoPartnerId" IS NULL')
        .andWhere(CONTROLLED_PARTNER_SQL(channel, day))
        .andWhere(`NOT ${OPEN_MEMBER_SQL(channel, day)}`);
    if (teamAdministratorIds === null) return qb;
    return teamAdministratorIds.length
        ? qb.andWhere(`${partnerOwnerSql('p.id', day)} IN (:...orphanOwners)`, {
              orphanOwners: teamAdministratorIds,
          })
        : qb.andWhere('1 = 0');
}

export function applyUnassignedFilter(
    qb: SelectQueryBuilder<Partner>,
    today: string,
    channelId: number,
    filter: ListFilter | undefined,
): void {
    applyListFilter(configFor(today, channelId), qb, filter);
}

export function applyUnassignedSort(
    qb: SelectQueryBuilder<Partner>,
    today: string,
    channelId: number,
    sort: ListSort | undefined,
): void {
    applyListSort(configFor(today, channelId), qb, sort);
}

export const daysWithoutSql = (today: string): string => `('${today}'::date - ${SINCE_SQL})`;
