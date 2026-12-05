import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded, SqlParams } from 'shared';

import { MAX_EFFECTIVE_PRODUCTS, MAX_PAIRS_PER_TERRITORY } from './product-limits';
import type { ProductListItemDto } from './product-list-preview.service';
import { productListSql, type ProductListPaging } from './product-list-sql';
import { ProductRangeService, type ConflictGroups } from './product-range.service';
import { countedPairSql, pairsSelectSql } from './product-rule-sql';
import { ProductTransferSqlService } from './product-transfer-sql.service';
import { gainCte, gainDigestSql } from './range-gain-sql';

export interface RangeGainSize {
    // Distinct gained products, and the products and pairs of the range with them; each capped at its limit plus one.
    products: number;
    productsAfter: number;
    pairsAfter: number;
}

// Reads what an application of the gains from a day would add; writes nothing.
@Injectable()
export class RangeGainReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly rules: ProductTransferSqlService,
        private readonly ranges: ProductRangeService,
    ) {}

    async build(
        ctx: RequestContext,
        territoryId: number,
        day: string,
    ): Promise<{ cte: string; territoryRef: string; params: SqlParams }> {
        const params = new SqlParams();
        const rules = await this.rules.rules(ctx, territoryId, day);
        return { ...gainCte(territoryId, rules, day, params), params };
    }

    async count(ctx: RequestContext, territoryId: number, day: string): Promise<number> {
        const { cte, params } = await this.build(ctx, territoryId, day);
        const [row] = await ctxQueryBounded<{ n: number }>(
            this.connection,
            ctx,
            `WITH ${cte}
             SELECT count(*)::int AS n
             FROM (SELECT DISTINCT "productId" FROM gain_range LIMIT ${MAX_EFFECTIVE_PRODUCTS + 1}) a`,
            params.values,
            1,
        );
        return row.n;
    }

    async size(ctx: RequestContext, territoryId: number, day: string): Promise<RangeGainSize> {
        const { cte, params, territoryRef } = await this.build(ctx, territoryId, day);
        const dayRef = params.add(day);
        const [row] = await ctxQueryBounded<RangeGainSize>(
            this.connection,
            ctx,
            `WITH ${cte}
             SELECT (SELECT count(*) FROM (SELECT DISTINCT "productId" FROM gain_range
                        LIMIT ${MAX_EFFECTIVE_PRODUCTS + 1}) a)::int AS products,
                    (SELECT count(*) FROM (SELECT DISTINCT "productId" FROM after_range
                        WHERE "validTo" IS NULL OR "validTo" > ${dayRef}::date
                        LIMIT ${MAX_EFFECTIVE_PRODUCTS + 1}) b)::int AS "productsAfter",
                    (SELECT count(*) FROM (SELECT 1 FROM (${pairsSelectSql('after_range', territoryRef)}) q
                        WHERE ${countedPairSql('q')} LIMIT ${MAX_PAIRS_PER_TERRITORY + 1}) c)::int AS "pairsAfter"`,
            params.values,
            1,
        );
        return row;
    }

    // The digest of the whole gained set from the day; meant for a set inside the limits.
    async digest(ctx: RequestContext, territoryId: number, day: string): Promise<string> {
        const { cte, params } = await this.build(ctx, territoryId, day);
        const [row] = await ctxQueryBounded<{ digest: string }>(
            this.connection,
            ctx,
            `WITH ${cte} SELECT ${gainDigestSql('gain_range')} AS digest`,
            params.values,
            1,
        );
        return row.digest;
    }

    // Customers whose slices with the gained products would hit another territory of theirs.
    async conflicts(
        ctx: RequestContext,
        territoryId: number,
        day: string,
    ): Promise<ConflictGroups> {
        const { cte, params, territoryRef } = await this.build(ctx, territoryId, day);
        return this.ranges.conflictRows(
            ctx,
            `${cte}, cand AS (${pairsSelectSql('gain_range', territoryRef)})`,
            params.values,
        );
    }

    async list(
        ctx: RequestContext,
        territoryId: number,
        day: string,
        paging: ProductListPaging,
    ): Promise<{ items: ProductListItemDto[]; totalItems: number }> {
        const { cte, params } = await this.build(ctx, territoryId, day);
        const sql = productListSql(
            `${cte}, final_range AS (SELECT * FROM gain_range)`,
            params,
            paging,
        );
        const items = await ctxQuery<ProductListItemDto[]>(
            this.connection,
            ctx,
            sql.page,
            params.values,
        );
        const [row] = await ctxQuery<Array<{ total: number }>>(
            this.connection,
            ctx,
            sql.count,
            params.values.slice(0, sql.countParamCount),
        );
        return { items, totalItems: row?.total ?? 0 };
    }
}
