// The grant's counterparty ids are text in a json column of the registry entry (alias `entry`), so non-numeric ones are skipped.
export const ENTRY_COUNTERPARTY_IDS_SQL = `ARRAY(SELECT CAST(ce AS int)
    FROM jsonb_array_elements_text(CAST("entry"."counterpartyIds" AS jsonb)) ce WHERE ce ~ '^[0-9]{1,9}$')`;

export const currentLinkSql = (alias: string): string =>
    `"${alias}"."validFrom" <= CURRENT_DATE AND ("${alias}"."validTo" IS NULL OR "${alias}"."validTo" > CURRENT_DATE)`;

export const CURRENT_PARTNER_IDS_SQL = `ARRAY(SELECT DISTINCT CAST(cpl."partnerId" AS text) FROM "partner_counterparty" cpl
    INNER JOIN "partner" cpn ON cpn."id" = cpl."partnerId" AND cpn."retiredIntoPartnerId" IS NULL
    WHERE cpl."counterpartyId" = ANY(${ENTRY_COUNTERPARTY_IDS_SQL}) AND ${currentLinkSql('cpl')})`;
