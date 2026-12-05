import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

export interface FreezeScope {
    territoryId: number;
    customers: readonly string[];
    period: { from: string; to: string };
}

// Parameters: $1 territory, $2 customer ERP ids, $3 period start, $4 period end (inclusive).
export const LIVE_RANGES = `
    SELECT c."erpId" AS "customerErpId", p."customFieldsExternalid" AS "productErpId",
           cp."territoryId" AS "productTerritoryId", cp."validFrom", cp."validTo"
      FROM "territory" t
      JOIN "territory_counterparty_product" cp ON cp."channelId" = t."channelId"
       AND (CASE WHEN t."type" = 'product' THEN cp."territoryId" = t."id" ELSE cp."territoryId" <> t."id" END)
      JOIN "counterparty" c ON c."id" = cp."counterpartyId"
      JOIN "product" p ON p."id" = cp."productId"
     WHERE t."id" = $1 AND c."erpId" = ANY($2::text[])
       AND p."customFieldsExternalid" IS NOT NULL AND p."customFieldsExternalid" <> ''
       AND cp."validFrom" <= $4::date AND (cp."validTo" IS NULL OR cp."validTo" > $3::date)`;

// Days covered inside the period, so a range cut into two rows of the same days is no change.
const coverage = (source: string): string => `
    SELECT "customerErpId", "productErpId", "productTerritoryId",
           range_agg(daterange("validFrom", "validTo") * daterange($3::date, $4::date + 1)) AS days
      FROM (${source}) s
     WHERE NOT isempty(daterange("validFrom", "validTo") * daterange($3::date, $4::date + 1))
     GROUP BY 1, 2, 3`;

const params = (scope: FreezeScope): unknown[] => [
    scope.territoryId,
    [...scope.customers],
    scope.period.from,
    scope.period.to,
];

// Freezes the product ranges of a version set-based; the caller holds the territory channel lock inside a transaction.
@Injectable()
export class PlanRangeFreezeService {
    constructor(private readonly connection: TransactionalConnection) {}

    async capture(ctx: RequestContext, versionId: number, scope: FreezeScope): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `INSERT INTO "sales_plan_version_range"
                ("versionId", "customerErpId", "productErpId", "productTerritoryId", "validFrom", "validTo")
             SELECT $5::int, l.* FROM (${LIVE_RANGES}) l`,
            [...params(scope), versionId],
        );
        await ctxQuery(
            this.connection,
            ctx,
            `INSERT INTO "sales_plan_version_rule"
                ("versionId", "ruleUuid", "productTerritoryId", "exclude", "validFrom", "validTo", "filter")
             SELECT $1::int, r."uuid", r."territoryId", r."exclude", r."validFrom", r."validTo", r."filter"
               FROM "territory_product_rule" r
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

    // True when the live ranges still cover the same days per customer, product and product territory.
    async matches(ctx: RequestContext, versionId: number, scope: FreezeScope): Promise<boolean> {
        const [row] = await ctxQueryBounded<{ differs: boolean }>(
            this.connection,
            ctx,
            `WITH live AS (${coverage(LIVE_RANGES)}),
                  frozen AS (${coverage(`SELECT * FROM "sales_plan_version_range" WHERE "versionId" = $5 AND $1::int > 0 AND "customerErpId" = ANY($2::text[])`)})
             SELECT EXISTS (SELECT * FROM live EXCEPT SELECT * FROM frozen)
                 OR EXISTS (SELECT * FROM frozen EXCEPT SELECT * FROM live) AS differs`,
            [...params(scope), versionId],
            1,
        );
        return !row.differs;
    }
}
