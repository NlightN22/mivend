import {
    applyListFilter,
    applyListSort,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import { CONTROLLED_GROUPS_SQL } from '../control-closure';
import { storedRangeCte } from '../product/control-uncovered-sql';

export const TODAY = 'gapToday';

const OPEN = (alias: string): string =>
    `${alias}."validFrom" <= :${TODAY}::date AND (${alias}."validTo" IS NULL OR ${alias}."validTo" > :${TODAY}::date)`;

// One row per active partner and controlled channel: range products none of its counterparties is served for today.
export const partnerGapsSql = (): string =>
    `WITH ${storedRangeCte(`:${TODAY}`, null)},
     cp AS (SELECT DISTINCT pc."partnerId", pc."counterpartyId", cg."channelId"
        FROM ${CONTROLLED_GROUPS_SQL} cg
        JOIN counterparty c ON c."erpGroupLabel" = cg."groupErpId" AND c."isActive" = true
        JOIN partner_counterparty pc ON pc."counterpartyId" = c.id AND ${OPEN('pc')}),
     rng_n AS (SELECT "channelId", count(*) AS n FROM rng GROUP BY "channelId"),
     cov AS (SELECT cp."partnerId", cp."channelId", count(DISTINCT s."productId") AS n
        FROM cp JOIN territory_counterparty_product s
          ON s."counterpartyId" = cp."counterpartyId" AND s."channelId" = cp."channelId" AND ${OPEN('s')}
        JOIN rng ON rng."channelId" = s."channelId" AND rng."productId" = s."productId"
        GROUP BY cp."partnerId", cp."channelId"),
     part AS (SELECT DISTINCT "partnerId", "channelId" FROM cp)
     SELECT p.id AS "partnerId", p.number AS "partnerNumber", p.name AS "partnerName",
            part."channelId", ch.name AS "channelName",
            (rng_n.n - COALESCE(cov.n, 0))::int AS uncovered,
            EXISTS (SELECT 1 FROM partner_territory_member m WHERE m."partnerId" = p.id
                AND m."channelId" = part."channelId" AND ${OPEN('m')}) AS "inTerritory"
     FROM part JOIN partner p ON p.id = part."partnerId" AND p.status = 'active' AND p."retiredIntoPartnerId" IS NULL
     JOIN sales_channel ch ON ch.id = part."channelId"
     JOIN rng_n ON rng_n."channelId" = part."channelId"
     LEFT JOIN cov ON cov."partnerId" = part."partnerId" AND cov."channelId" = part."channelId"`;

// Territory pairs of one channel that hold one partner today and whose product ranges share products today.
export const overlapsSql = (partnerVisible: string): string =>
    `WITH pairs AS (SELECT a."territoryId", b."territoryId" AS "otherTerritoryId", a."channelId",
            count(*)::int AS partners, min(a."partnerId") AS "firstPartnerId"
        FROM partner_territory_member a
        JOIN partner_territory_member b ON b."partnerId" = a."partnerId" AND b."channelId" = a."channelId"
         AND b."territoryId" > a."territoryId" AND ${OPEN('b')}
        WHERE ${OPEN('a')} AND ${partnerVisible} GROUP BY a."territoryId", b."territoryId", a."channelId")
     SELECT pr."territoryId", ta.name AS "territoryName", pr."otherTerritoryId", tb.name AS "otherTerritoryName",
            pr."channelId", ch.name AS "channelName", pr.partners, p.id AS "partnerId", p.number AS "partnerNumber", p.name AS "partnerName",
            (SELECT count(DISTINCT ra."productId")::int FROM territory_product_range ra
              JOIN territory_product_range rb ON rb."productId" = ra."productId" AND rb."territoryId" = pr."otherTerritoryId"
               AND ${OPEN('rb')}
              WHERE ra."territoryId" = pr."territoryId" AND ${OPEN('ra')}) AS products
     FROM pairs pr JOIN territory ta ON ta.id = pr."territoryId" JOIN territory tb ON tb.id = pr."otherTerritoryId"
     JOIN sales_channel ch ON ch.id = pr."channelId" JOIN partner p ON p.id = pr."firstPartnerId"`;

const GAP_FIELDS: Record<string, FieldSpec> = {
    partnerNumber: { kind: 'string', sql: 'u."partnerNumber"' },
    partnerName: { kind: 'string', sql: 'u."partnerName"' },
    channelId: {
        kind: 'string',
        sql: 'u."channelId"::text',
        operators: ['eq', 'notEq', 'in', 'notIn'],
    },
    uncovered: { kind: 'number', sql: 'u.uncovered' },
    inTerritory: { kind: 'boolean', sql: 'u."inTerritory"' },
};

export const GAP_CONFIG: ListQueryConfig = {
    fields: GAP_FIELDS,
    sortable: ['partnerName', 'uncovered'],
    paramPrefix: 'gapFilter',
    defaultSql: 'u.uncovered',
    tiebreakerSql: 'u."partnerId"',
};

const OVERLAP_FIELDS: Record<string, FieldSpec> = {
    territoryName: { kind: 'string', sql: 'u."territoryName"' },
    otherTerritoryName: { kind: 'string', sql: 'u."otherTerritoryName"' },
    channelId: {
        kind: 'string',
        sql: 'u."channelId"::text',
        operators: ['eq', 'notEq', 'in', 'notIn'],
    },
    products: { kind: 'number', sql: 'u.products' },
    partners: { kind: 'number', sql: 'u.partners' },
};

export const OVERLAP_CONFIG: ListQueryConfig = {
    fields: OVERLAP_FIELDS,
    sortable: ['products', 'partners', 'territoryName'],
    paramPrefix: 'overlapFilter',
    defaultSql: 'u.products',
    tiebreakerSql: '(u."territoryId"::text || \'-\' || u."otherTerritoryId"::text)',
};

export const applyFilter = <E extends object>(
    config: ListQueryConfig,
    qb: SelectQueryBuilder<E>,
    filter: ListFilter | undefined,
): void => applyListFilter(config, qb, filter);

export const applySort = <E extends object>(
    config: ListQueryConfig,
    qb: SelectQueryBuilder<E>,
    sort: ListSort | undefined,
): void => applyListSort(config, qb, sort);
