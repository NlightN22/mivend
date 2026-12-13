import { derivedMembershipSql } from './derived-membership-sql';

// $1 = day. One row per (counterparty, channel, territory, kind) with the side that holds it and the link facts.
const JOINED = `WITH s AS (
        SELECT "counterpartyId", "territoryId", "channelId", kind FROM territory_member
        WHERE "validFrom" <= $1::date AND ("validTo" IS NULL OR "validTo" > $1::date)
    ), d AS (${derivedMembershipSql('$1')}),
    j AS (
        SELECT COALESCE(s."counterpartyId", d."counterpartyId") AS "counterpartyId",
            COALESCE(s."channelId", d."channelId") AS "channelId",
            COALESCE(s."territoryId", d."territoryId") AS "territoryId",
            COALESCE(s.kind, d.kind) AS kind,
            CASE WHEN s."counterpartyId" IS NULL THEN 'derived'
                 WHEN d."counterpartyId" IS NULL THEN 'stored' ELSE 'both' END AS side
        FROM s FULL JOIN d ON d."counterpartyId" = s."counterpartyId" AND d."channelId" = s."channelId"
            AND d."territoryId" = s."territoryId" AND d.kind = s.kind
    ), f AS (
        SELECT j.*, pc."partnerId" IS NOT NULL AS "hasLink",
            EXISTS (SELECT 1 FROM j k WHERE k."counterpartyId" = j."counterpartyId" AND k."channelId" = j."channelId"
                AND k."territoryId" = j."territoryId" AND k.kind <> j.kind AND k.side <> j.side
                AND j.side <> 'both' AND k.side <> 'both') AS "kindDiffers",
            EXISTS (SELECT 1 FROM partner_territory_member ptm WHERE ptm."partnerId" = pc."partnerId"
                AND ptm."channelId" = j."channelId" AND ptm."validFrom" <= $1::date
                AND (ptm."validTo" IS NULL OR ptm."validTo" > $1::date)) AS "partnerHasTerritory"
        FROM j LEFT JOIN partner_counterparty pc ON pc."counterpartyId" = j."counterpartyId"
            AND pc."validFrom" <= $1::date AND (pc."validTo" IS NULL OR pc."validTo" > $1::date)
    )`;

export const PARITY_COUNTS_SQL = `${JOINED}
    SELECT "channelId", side, "hasLink", "partnerHasTerritory", "kindDiffers", count(*)::int AS n
    FROM f GROUP BY "channelId", side, "hasLink", "partnerHasTerritory", "kindDiffers"`;

export const PARITY_SAMPLE_SQL = `${JOINED}
    SELECT f."counterpartyId", c."erpId" AS "counterpartyErpId", f."channelId", f."territoryId", f.kind, f.side,
        f."hasLink", f."partnerHasTerritory", f."kindDiffers"
    FROM f JOIN counterparty c ON c.id = f."counterpartyId" WHERE f.side <> 'both'
    ORDER BY f."channelId", f."counterpartyId", f."territoryId", f.kind LIMIT $2`;
