import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    ctxQuery,
    ctxQueryBounded,
    effectiveRangeCte,
    SqlParams,
    type ProductRuleRow,
} from 'shared';

import { todayIso } from '../date-rules';
import {
    MAX_CONFLICT_GROUPS,
    MAX_EFFECTIVE_PRODUCTS,
    MAX_PAIRS_PER_TERRITORY,
} from './product-limits';
import {
    countedPairSql,
    finalRangeCte,
    pairsSelectSql,
    TERRITORY_RANGE,
    type RangeTable,
} from './product-rule-sql';
import type { ProductConflictDto } from './product-rule-types';

const CONFLICT_SCAN = 1_000;

// Only products with a current or future period count toward the limit; ended history is free.
const countedProductsSql = (todayRef: string): string =>
    `SELECT DISTINCT "productId" FROM final_range
     WHERE "validTo" IS NULL OR "validTo" > ${todayRef}::date LIMIT ${MAX_EFFECTIVE_PRODUCTS + 1}`;

export interface ProductMeasure {
    effectiveProducts: number;
    pairs: number;
}

export interface ConflictGroups {
    items: ProductConflictDto[];
    total: number;
}

// The effective product periods of a territory, from its rules, in Postgres.
@Injectable()
export class ProductRangeService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Read-only; counts are capped at the limit plus one so a huge filter costs one bounded query.
    async measure(
        ctx: RequestContext,
        territoryId: number,
        rules: readonly ProductRuleRow[],
        day: string,
    ): Promise<ProductMeasure> {
        const params = new SqlParams();
        const territoryRef = params.add(territoryId);
        const dayRef = params.add(day);
        const cte = `${effectiveRangeCte(rules, day, params)},\n${finalRangeCte(territoryRef, dayRef)}`;
        const todayRef = params.add(todayIso());
        const [row] = await ctxQueryBounded<{ products: number; pairs: number }>(
            this.connection,
            ctx,
            `WITH ${cte}
             SELECT (SELECT count(*) FROM (${countedProductsSql(todayRef)}) a)::int AS products,
                    (SELECT count(*) FROM (SELECT 1 FROM (${pairsSelectSql('final_range', territoryRef)}) q WHERE ${countedPairSql('q')} LIMIT ${MAX_PAIRS_PER_TERRITORY + 1}) b)::int AS pairs`,
            params.values,
            1,
        );
        return { effectiveProducts: row.products, pairs: row.pairs };
    }

    // Pairs of the final range against the slices of the other territories of the counterparty.
    async conflicts(
        ctx: RequestContext,
        territoryId: number,
        rules: readonly ProductRuleRow[],
        day: string,
        ignoreTerritoryId?: number,
    ): Promise<ConflictGroups> {
        const params = new SqlParams();
        const territoryRef = params.add(territoryId);
        const dayRef = params.add(day);
        const cte = `${effectiveRangeCte(rules, day, params)},\n${finalRangeCte(territoryRef, dayRef)},
            cand AS (${pairsSelectSql('final_range', territoryRef)})`;
        return this.conflictRows(ctx, cte, params.values, ignoreTerritoryId);
    }

    // Replaces the periods from `day` on with the ones the rules give; the periods before stay as they were.
    async rebuild(
        ctx: RequestContext,
        ownerId: number,
        rules: readonly ProductRuleRow[],
        day: string,
        target: RangeTable = TERRITORY_RANGE,
    ): Promise<void> {
        const del = [ownerId, day];
        await ctxQuery(
            this.connection,
            ctx,
            `DELETE FROM ${target.table} WHERE "${target.owner}" = $1 AND "validFrom" >= $2::date`,
            del,
        );
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE ${target.table} SET "validTo" = $2::date
             WHERE "${target.owner}" = $1 AND "validFrom" < $2::date AND ("validTo" IS NULL OR "validTo" > $2::date)`,
            del,
        );
        const params = new SqlParams();
        const ownerRef = params.add(ownerId);
        await ctxQuery(
            this.connection,
            ctx,
            `WITH ${effectiveRangeCte(rules, day, params)}
             INSERT INTO ${target.table} ("${target.owner}", "productId", "validFrom", "validTo")
             SELECT ${ownerRef}::int, "productId", "validFrom", "validTo" FROM eff_range`,
            params.values,
        );
    }

    // Counted products of a rule set, capped at the limit plus one.
    async countProducts(
        ctx: RequestContext,
        ownerId: number,
        rules: readonly ProductRuleRow[],
        day: string,
        target: RangeTable,
    ): Promise<number> {
        const params = new SqlParams();
        const ownerRef = params.add(ownerId);
        const dayRef = params.add(day);
        const cte = `${effectiveRangeCte(rules, day, params)},\n${finalRangeCte(ownerRef, dayRef, target)}`;
        const todayRef = params.add(todayIso());
        const [row] = await ctxQueryBounded<{ products: number }>(
            this.connection,
            ctx,
            `WITH ${cte} SELECT count(*)::int AS products
             FROM (${countedProductsSql(todayRef)}) a`,
            params.values,
            1,
        );
        return row.products;
    }

    // `cte` must define `cand` (the candidate pairs of one territory); used by the preview and the slice refresh.
    async conflictRows(
        ctx: RequestContext,
        cte: string,
        params: unknown[],
        ignoreTerritoryId?: number,
    ): Promise<ConflictGroups> {
        const ignored = Number.isInteger(ignoreTerritoryId)
            ? ` AND x."territoryId" <> ${ignoreTerritoryId}`
            : '';
        const rows = await ctxQueryBounded<{
            counterpartyId: number;
            erpId: string;
            counterpartyName: string;
            otherTerritoryId: number;
            otherName: string;
            partnerNumber: string | null;
            partnerName: string | null;
            products: number;
            from: string;
            to: string | null;
            total: number;
        }>(
            this.connection,
            ctx,
            `WITH ${cte},
             hits AS (
                SELECT cand."counterpartyId", x."territoryId" AS "otherTerritoryId", cand."productId",
                       daterange(x."validFrom", x."validTo") * daterange(cand."validFrom", cand."validTo") AS ov
                FROM cand JOIN territory_counterparty_product x
                  ON x."counterpartyId" = cand."counterpartyId" AND x."channelId" = cand."channelId"
                 AND x."productId" = cand."productId" AND x."territoryId" <> cand."territoryId"${ignored}
                 AND daterange(x."validFrom", x."validTo") && daterange(cand."validFrom", cand."validTo")),
             grouped AS (
                SELECT "counterpartyId", "otherTerritoryId", count(DISTINCT "productId")::int AS products,
                       min(lower(ov))::text AS "from",
                       CASE WHEN bool_or(upper(ov) IS NULL) THEN NULL ELSE max(upper(ov))::text END AS "to"
                FROM hits GROUP BY "counterpartyId", "otherTerritoryId" LIMIT ${CONFLICT_SCAN})
             SELECT g."counterpartyId", c."erpId", c."shortName" AS "counterpartyName", g."otherTerritoryId", t."name" AS "otherName",
                    pr.number AS "partnerNumber", pr.name AS "partnerName",
                    g.products, g."from", g."to", (SELECT count(*) FROM grouped)::int AS total
             FROM grouped g
             JOIN counterparty c ON c.id = g."counterpartyId"
             LEFT JOIN LATERAL (SELECT p.number, p.name FROM partner_counterparty pc
                JOIN partner p ON p.id = pc."partnerId"
                WHERE pc."counterpartyId" = g."counterpartyId" AND pc."validTo" IS NULL
                ORDER BY pc."validFrom" DESC LIMIT 1) pr ON true
             JOIN territory t ON t.id = g."otherTerritoryId"
             ORDER BY g."counterpartyId", g."otherTerritoryId"`,
            params,
            CONFLICT_SCAN,
        );
        return {
            total: rows[0]?.total ?? 0,
            items: rows.slice(0, MAX_CONFLICT_GROUPS).map(row => ({
                counterpartyId: String(row.counterpartyId),
                counterpartyErpId: row.erpId,
                counterpartyName: row.counterpartyName,
                otherTerritoryId: String(row.otherTerritoryId),
                otherTerritoryName: row.otherName,
                partnerNumber: row.partnerNumber,
                partnerName: row.partnerName,
                products: row.products,
                from: row.from,
                to: row.to,
            })),
        };
    }
}
