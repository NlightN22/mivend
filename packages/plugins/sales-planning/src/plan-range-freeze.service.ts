import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

export interface FreezeScope {
    territoryId: number;
    partners: readonly string[];
    period: { from: string; to: string };
}

// Parameters: $1 territory, $2 partner uuids, $3 period start, $4 period end (inclusive).
// One row per counterparty of the partner, cut to the days it is linked to that partner; "unit" is the key of a fact read.
export const LIVE_UNIT_RANGES = `
    SELECT p."uuid" AS "partnerUuid", p."uuid"::text || '|' || c."erpId" AS "unit",
           prod."customFieldsExternalid" AS "productErpId", cp."territoryId" AS "productTerritoryId",
           GREATEST(cp."validFrom", pc."validFrom") AS "validFrom",
           CASE WHEN cp."validTo" IS NULL THEN pc."validTo" WHEN pc."validTo" IS NULL THEN cp."validTo"
                ELSE LEAST(cp."validTo", pc."validTo") END AS "validTo"
      FROM "territory" t
      JOIN "territory_counterparty_product" cp ON cp."channelId" = t."channelId"
       AND (CASE WHEN t."type" = 'product' THEN cp."territoryId" = t."id" ELSE cp."territoryId" <> t."id" END)
      JOIN "partner_counterparty" pc ON pc."counterpartyId" = cp."counterpartyId"
       AND daterange(cp."validFrom", cp."validTo") && daterange(pc."validFrom", pc."validTo")
      JOIN "partner" p ON p."id" = pc."partnerId"
      JOIN "counterparty" c ON c."id" = cp."counterpartyId"
      JOIN "product" prod ON prod."id" = cp."productId"
     WHERE t."id" = $1 AND p."uuid" = ANY($2::uuid[]) AND c."erpId" IS NOT NULL AND c."erpId" <> ''
       AND prod."customFieldsExternalid" IS NOT NULL AND prod."customFieldsExternalid" <> ''
       AND cp."validFrom" <= $4::date AND (cp."validTo" IS NULL OR cp."validTo" > $3::date)
       AND pc."validFrom" <= $4::date AND (pc."validTo" IS NULL OR pc."validTo" > $3::date)`;

// The days of a partner's range, the counterparties merged: touching and overlapping days are one row.
const LIVE_RANGES = `
    SELECT "partnerUuid", "productErpId", "productTerritoryId", lower(r) AS "validFrom",
           CASE WHEN upper_inf(r) THEN NULL ELSE upper(r) END AS "validTo"
      FROM (SELECT "partnerUuid", "productErpId", "productTerritoryId",
                   unnest(range_agg(daterange("validFrom", "validTo"))) AS r
              FROM (${LIVE_UNIT_RANGES}) u GROUP BY 1, 2, 3) m`;

// Days covered inside the period, so a range cut into two rows of the same days is no change.
const coverage = (source: string): string => `
    SELECT "partnerUuid", "productErpId", "productTerritoryId",
           range_agg(daterange("validFrom", "validTo") * daterange($3::date, $4::date + 1)) AS days
      FROM (${source}) s
     WHERE NOT isempty(daterange("validFrom", "validTo") * daterange($3::date, $4::date + 1))
     GROUP BY 1, 2, 3`;

const params = (scope: FreezeScope): unknown[] => [
    scope.territoryId,
    [...scope.partners],
    scope.period.from,
    scope.period.to,
];

// Freezes the product ranges of a version set-based; a pinned scope rule is frozen as the rows of its pinned version, so later scope edits and retire cannot change it; the caller holds the territory channel lock inside a transaction.
@Injectable()
export class PlanRangeFreezeService {
    constructor(private readonly connection: TransactionalConnection) {}

    async capture(ctx: RequestContext, versionId: number, scope: FreezeScope): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `INSERT INTO "sales_plan_version_range"
                ("versionId", "partnerUuid", "productErpId", "productTerritoryId", "validFrom", "validTo")
             SELECT $5::int, l.* FROM (${LIVE_RANGES}) l`,
            [...params(scope), versionId],
        );
        await ctxQuery(
            this.connection,
            ctx,
            `INSERT INTO "sales_plan_version_rule"
                ("versionId", "ruleUuid", "productTerritoryId", "exclude", "validFrom", "validTo", "filter")
             SELECT $1::int, r."uuid", r."territoryId", q."exclude", r."validFrom", r."validTo", q."filter"
               FROM "territory_product_rule" r
              CROSS JOIN LATERAL (
                    SELECT r."exclude", r."filter" WHERE r."productScopeUuid" IS NULL
                    UNION ALL
                    SELECT (e ->> 'exclude')::boolean, e -> 'filter'
                      FROM "product_scope" s
                      JOIN "product_scope_version" v ON v."scopeId" = s."id" AND v."state" <> 'draft'
                     CROSS JOIN LATERAL jsonb_array_elements(v."rules") e
                     WHERE s."uuid" = r."productScopeUuid" AND v."version" = r."scopeVersion") q
              WHERE (r."territoryId" IN (SELECT "productTerritoryId" FROM "sales_plan_version_range" WHERE "versionId" = $1)
                     OR r."territoryId" = (SELECT "id" FROM "territory" WHERE "id" = $2 AND "type" = 'product'))
                AND r."validFrom" <= $4::date AND (r."validTo" IS NULL OR r."validTo" > $3::date)
                AND (r."validTo" IS NULL OR r."validTo" > r."validFrom")`,
            [versionId, scope.territoryId, scope.period.from, scope.period.to],
        );
    }

    async drop(ctx: RequestContext, versionId: number): Promise<void> {
        for (const table of ['sales_plan_version_range', 'sales_plan_version_rule']) {
            await ctxQuery(this.connection, ctx, `DELETE FROM "${table}" WHERE "versionId" = $1`, [
                versionId,
            ]);
        }
    }

    // True when the live ranges still cover the same days per partner, product and product territory.
    async matches(ctx: RequestContext, versionId: number, scope: FreezeScope): Promise<boolean> {
        const [row] = await ctxQueryBounded<{ differs: boolean }>(
            this.connection,
            ctx,
            `WITH live AS (${coverage(LIVE_RANGES)}),
                  frozen AS (${coverage(`SELECT * FROM "sales_plan_version_range" WHERE "versionId" = $5 AND $1::int > 0 AND "partnerUuid" = ANY($2::uuid[])`)})
             SELECT EXISTS (SELECT * FROM live EXCEPT SELECT * FROM frozen)
                 OR EXISTS (SELECT * FROM frozen EXCEPT SELECT * FROM live) AS differs`,
            [...params(scope), versionId],
            1,
        );
        return !row.differs;
    }
}
