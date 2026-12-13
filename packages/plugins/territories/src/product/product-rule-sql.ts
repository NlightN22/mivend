import { todayIso } from '../date-rules';
import { derivedMembershipSql } from '../partner-territory/derived-membership-sql';

// Where a materialized range lives: a territory's own range or the controlled range of a channel.
export interface RangeTable {
    table: string;
    owner: string;
}

export const TERRITORY_RANGE: RangeTable = {
    table: 'territory_product_range',
    owner: 'territoryId',
};
export const CONTROL_RANGE: RangeTable = {
    table: 'territory_product_control_range',
    owner: 'channelId',
};

// The range as it will be after a change from `dayRef`: the stored periods before it (clipped) plus the new ones.
export function finalRangeCte(
    ownerRef: string,
    dayRef: string,
    target: RangeTable = TERRITORY_RANGE,
): string {
    return `final_range AS (
        SELECT "productId", "validFrom",
               CASE WHEN "validTo" IS NULL OR "validTo" > ${dayRef}::date THEN ${dayRef}::date ELSE "validTo" END AS "validTo"
        FROM ${target.table} WHERE "${target.owner}" = ${ownerRef} AND "validFrom" < ${dayRef}::date
        UNION ALL SELECT "productId", "validFrom", "validTo" FROM eff_range)`;
}

// One row per derived member period (partner member crossed with the link) crossed with a range period; `range` is a table or CTE with productId, validFrom, validTo.
export const pairsSelectSql = (range: string, territoryRef: string, extraWhere = ''): string =>
    `SELECT m."counterpartyId", m."territoryId", m."channelId", r."productId",
            lower(x.i) AS "validFrom", upper(x.i) AS "validTo"
     FROM (${derivedMembershipSql()}) m
     JOIN ${range} r ON daterange(m."validFrom", m."validTo") && daterange(r."validFrom", r."validTo")
     CROSS JOIN LATERAL (SELECT daterange(m."validFrom", m."validTo") * daterange(r."validFrom", r."validTo") AS i) x
     WHERE m."territoryId" = ${territoryRef}${extraWhere}`;

// Only pairs that are current or future count toward the pair limit; closed history is kept but free.
export const countedPairSql = (alias: string): string =>
    `(${alias}."validTo" IS NULL OR ${alias}."validTo" > '${todayIso()}'::date)`;
