import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    ctxQueryBounded,
    effectiveRangeCte,
    SqlParams,
    type ProductRuleRow,
    rulesFrom,
} from 'shared';

import { TerritoryProductRule } from '../entities/territory-product-rule.entity';
import { MAX_EFFECTIVE_PRODUCTS, MAX_PAIRS_PER_TERRITORY } from './product-limits';
import { ProductRangeService } from './product-range.service';
import { ProductRuleRowsService } from './product-rule-rows.service';
import { finalRangeCte, pairsSelectSql } from './product-rule-sql';
import { RangeGainReadService } from './range-gain-read.service';
import type { DriftMeasure } from './violation-rules';

const OVERLAP_GROUP_CEILING = 1_000;

// Compares the rules' fresh effective set with the materialized range; reads only, never writes the range or the slices.
@Injectable()
export class ViolationDriftService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly ranges: ProductRangeService,
        private readonly gains: RangeGainReadService,
        private readonly ruleRows: ProductRuleRowsService,
    ) {}

    async measure(ctx: RequestContext, territoryId: number, day: string): Promise<DriftMeasure> {
        const rules = await this.rules(ctx, territoryId, day);
        const size = await this.ranges.measure(ctx, territoryId, rules, day);
        const lostProducts = await this.lost(ctx, territoryId, rules, day);
        const overLimit =
            size.effectiveProducts > MAX_EFFECTIVE_PRODUCTS || size.pairs > MAX_PAIRS_PER_TERRITORY;
        return {
            lostProducts,
            gainedProducts: overLimit ? 0 : await this.gains.count(ctx, territoryId, day),
            freshProducts: size.effectiveProducts,
            freshPairs: size.pairs,
            overlaps: overLimit ? [] : await this.overlaps(ctx, territoryId, rules, day),
        };
    }

    private async rules(
        ctx: RequestContext,
        territoryId: number,
        day: string,
    ): Promise<ProductRuleRow[]> {
        const repo = this.connection.getRepository(ctx, TerritoryProductRule);
        const stored = (await rulesFrom(repo, 'territoryId', territoryId, day)).map(row => ({
            exclude: row.exclude,
            validFrom: row.validFrom,
            validTo: row.validTo,
            filter: row.filter,
            productScopeUuid: row.productScopeUuid,
            scopeVersion: row.scopeVersion,
        }));
        return this.ruleRows.expand(ctx, stored);
    }

    // Products whose stored periods from `day` on are not fully inside the fresh periods.
    private async lost(
        ctx: RequestContext,
        territoryId: number,
        rules: readonly ProductRuleRow[],
        day: string,
    ): Promise<number> {
        const params = new SqlParams();
        const territoryRef = params.add(territoryId);
        const dayRef = params.add(day);
        const [row] = await ctxQueryBounded<{ n: number }>(
            this.connection,
            ctx,
            `WITH ${effectiveRangeCte(rules, day, params)},
             stored AS (SELECT "productId",
                    range_agg(daterange(GREATEST("validFrom", ${dayRef}::date), "validTo")) AS mr
                FROM territory_product_range
                WHERE "territoryId" = ${territoryRef} AND ("validTo" IS NULL OR "validTo" > ${dayRef}::date)
                GROUP BY "productId"),
             fresh AS (SELECT "productId", range_agg(daterange("validFrom", "validTo")) AS mr
                FROM eff_range GROUP BY "productId")
             SELECT count(*)::int AS n FROM stored s LEFT JOIN fresh f USING ("productId")
             WHERE NOT isempty(s.mr - COALESCE(f.mr, '{}'::datemultirange))`,
            params.values,
            1,
        );
        return row.n;
    }

    // One group per other territory: the fresh pairs that its materialized slices already hold.
    private overlaps(
        ctx: RequestContext,
        territoryId: number,
        rules: readonly ProductRuleRow[],
        day: string,
    ): Promise<DriftMeasure['overlaps']> {
        const params = new SqlParams();
        const territoryRef = params.add(territoryId);
        const dayRef = params.add(day);
        return ctxQueryBounded(
            this.connection,
            ctx,
            `WITH ${effectiveRangeCte(rules, day, params)},
             ${finalRangeCte(territoryRef, dayRef)},
             cand AS (${pairsSelectSql('final_range', territoryRef)})
             SELECT x."territoryId" AS "otherTerritoryId", MIN(cand."counterpartyId") AS "counterpartyId",
                    count(DISTINCT cand."productId")::int AS "productCount"
             FROM cand JOIN territory_counterparty_product x
               ON x."counterpartyId" = cand."counterpartyId" AND x."channelId" = cand."channelId"
              AND x."productId" = cand."productId" AND x."territoryId" <> cand."territoryId"
              AND daterange(x."validFrom", x."validTo") && daterange(cand."validFrom", cand."validTo")
             GROUP BY x."territoryId"`,
            params.values,
            OVERLAP_GROUP_CEILING,
        );
    }
}
