import { CONTROLLED_GROUPS_SQL } from '../control-closure';
import { SqlParams } from './product-rule-sql';

export interface UncoveredScope {
    todayRef: string;
    teamRef: string;
    channelRef: string | null;
    counterpartyRef: string | null;
}

const ALIVE = `p."deletedAt" IS NULL`;

// The stored controlled range of today (all channels, or one) as rng("channelId","productId").
export function storedRangeCte(todayRef: string, channelRef: string | null): string {
    return `rng AS (SELECT DISTINCT r."channelId", r."productId" FROM territory_product_control_range r
        JOIN product p ON p.id = r."productId" AND ${ALIVE}
        WHERE r."validFrom" <= ${todayRef}::date AND (r."validTo" IS NULL OR r."validTo" > ${todayRef}::date)
          ${channelRef ? `AND r."channelId" = ${channelRef}` : ''})`;
}

// The range a draft would give, read from the `final_range` CTE of the same query, as rng for one channel.
export function draftRangeCte(todayRef: string, channelRef: string): string {
    return `rng AS (SELECT ${channelRef}::int AS "channelId", f."productId"
        FROM (SELECT DISTINCT "productId" FROM final_range
              WHERE "validFrom" <= ${todayRef}::date AND ("validTo" IS NULL OR "validTo" > ${todayRef}::date)) f
        JOIN product p ON p.id = f."productId" AND ${ALIVE})`;
}

// CTE list (no WITH), after `rng`, ending in unc("counterpartyId","name","channelId","uncovered"): per controlled
// customer the range products of its channel that no product territory serves today. Visibility is the team filter.
export function uncoveredCtes(scope: UncoveredScope): string {
    const { todayRef, teamRef, channelRef, counterpartyRef } = scope;
    return `cp AS (SELECT DISTINCT c.id AS "counterpartyId", c."shortName" AS name, cg."channelId"
            FROM ${CONTROLLED_GROUPS_SQL} cg JOIN counterparty c ON c."erpGroupLabel" = cg."groupErpId"
            WHERE c."isActive" = true AND (${teamRef}::text[] IS NULL OR c."managerErpId" = ANY(${teamRef}))
              ${channelRef ? `AND cg."channelId" = ${channelRef}` : ''}
              ${counterpartyRef ? `AND c.id = ${counterpartyRef}` : ''}),
        rng_n AS (SELECT "channelId", count(*) AS n FROM rng GROUP BY "channelId"),
        cov AS (SELECT s."counterpartyId", s."channelId", count(DISTINCT s."productId") AS n
            FROM territory_counterparty_product s
            JOIN rng ON rng."channelId" = s."channelId" AND rng."productId" = s."productId"
            JOIN cp ON cp."counterpartyId" = s."counterpartyId" AND cp."channelId" = s."channelId"
            WHERE s."validFrom" <= ${todayRef}::date AND (s."validTo" IS NULL OR s."validTo" > ${todayRef}::date)
            GROUP BY s."counterpartyId", s."channelId"),
        unc AS (SELECT cp."counterpartyId", cp.name, cp."channelId", rng_n.n - COALESCE(cov.n, 0) AS uncovered
            FROM cp JOIN rng_n ON rng_n."channelId" = cp."channelId"
            LEFT JOIN cov ON cov."counterpartyId" = cp."counterpartyId" AND cov."channelId" = cp."channelId")`;
}

export const newScope = (
    params: SqlParams,
    today: string,
    team: string[] | null,
    channelId: number | null,
    counterpartyId: number | null = null,
): UncoveredScope => ({
    todayRef: params.add(today),
    teamRef: params.add(team),
    channelRef: channelId === null ? null : params.add(channelId),
    counterpartyRef: counterpartyId === null ? null : params.add(counterpartyId),
});
