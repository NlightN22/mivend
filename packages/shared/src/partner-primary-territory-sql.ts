const OPEN_TODAY = `"ptm"."validFrom" <= CURRENT_DATE AND ("ptm"."validTo" IS NULL OR "ptm"."validTo" > CURRENT_DATE)`;

// The primary territories a partner is in today, the same fact that derives its account owner; partnerId is an outer-row SQL expression.
// Aliases ptm and ptt are taken inside.
export function partnerPrimaryTerritoryIdsSql(partnerId: string): string {
    return `ARRAY(SELECT DISTINCT CAST("ptm"."territoryId" AS text) FROM "partner_territory_member" "ptm"
        WHERE "ptm"."partnerId" = ${partnerId} AND "ptm"."kind" = 'primary' AND ${OPEN_TODAY})`;
}

export function partnerPrimaryTerritoryNamesSql(partnerId: string): string {
    return `(SELECT string_agg(DISTINCT "ptt"."name", ', ' ORDER BY "ptt"."name") FROM "partner_territory_member" "ptm"
        JOIN "territory" "ptt" ON "ptt"."id" = "ptm"."territoryId"
        WHERE "ptm"."partnerId" = ${partnerId} AND "ptm"."kind" = 'primary' AND ${OPEN_TODAY})`;
}
