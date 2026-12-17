import type { VisibleCounterparties } from './partner-list-query';

// $ledgerCodes: every stored code of the ledger currency; money is never summed across currencies.
const CODES = ':partnerLedgerCodes';

const seen = (visible: VisibleCounterparties | null, column: string): string =>
    visible ? ` AND ${column}::text IN (${visible.sql})` : '';

// Credit used = sum of each counterparty's positive balance, as in the partner finance read; NULL when no balance row exists (unknown, not zero).
export function creditUsedSql(partnerId: string, visible: VisibleCounterparties | null): string {
    return `(SELECT SUM(GREATEST("x"."bal", 0)) FROM (
        SELECT "b"."counterpartyId", SUM("b"."closingBalance") AS "bal" FROM "settlement_balance" "b"
        JOIN "partner_counterparty" "l" ON "l"."counterpartyId"::text = "b"."counterpartyId"
            AND "l"."partnerId" = ${partnerId} AND "l"."validTo" IS NULL
        WHERE NOT "b"."isDeleted" AND "b"."currency" = ANY(${CODES}::text[])${seen(visible, '"l"."counterpartyId"')}
        GROUP BY "b"."counterpartyId") "x")`;
}

// Net turnover of the last 12 months over the open, visible counterparties; NULL when none has a rolled-up day.
export function turnover12mSql(partnerId: string, visible: VisibleCounterparties | null): string {
    return `(SELECT SUM("r"."turnoverMinor") FROM "settlement_turnover_daily" "r"
        JOIN "counterparty" "c" ON "c"."erpId" = "r"."counterpartyErpId"
        JOIN "partner_counterparty" "l" ON "l"."counterpartyId" = "c"."id"
            AND "l"."partnerId" = ${partnerId} AND "l"."validTo" IS NULL
        WHERE "r"."day" > CURRENT_DATE - INTERVAL '12 months' AND "r"."currency" = ANY(${CODES}::text[])${seen(visible, '"c"."id"')})`;
}

export const openTerritoryIdsSql = (partnerId: string): string =>
    `ARRAY(SELECT "ptm"."territoryId"::text FROM "partner_territory_member" "ptm"
        WHERE "ptm"."partnerId" = ${partnerId} AND "ptm"."validTo" IS NULL)`;

export const openTerritoriesJsonSql = (partnerId: string): string =>
    `(SELECT COALESCE(json_agg(json_build_object('id', "t"."id", 'name', "t"."name") ORDER BY "t"."name", "t"."id"), '[]'::json)
        FROM (SELECT DISTINCT "tt"."id", "tt"."name" FROM "partner_territory_member" "ptm"
            JOIN "territory" "tt" ON "tt"."id" = "ptm"."territoryId"
            WHERE "ptm"."partnerId" = ${partnerId} AND "ptm"."validTo" IS NULL LIMIT 20) "t")`;

export const LEDGER_CODES_PARAM = 'partnerLedgerCodes';
