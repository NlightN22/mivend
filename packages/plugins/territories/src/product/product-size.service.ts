import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

import { TerritoryScopeService } from '../territory-scope.service';
import { MAX_PAIRS_PER_TERRITORY } from './product-limits';
import { countedPairSql } from './product-rule-sql';

export interface ProductSizeDto {
    totalRows: number;
    countedPairs: number;
    largestPairs: number;
    pairsLimit: number;
    // Named only for a caller who sees every territory.
    largestTerritoryId: string | null;
    largestTerritoryName: string | null;
    measuredAt: Date;
}

// Built per run: the counted-pair day is the day of the pass, not of the process start.
const measureSql = (): string => `WITH per AS (SELECT s."territoryId", count(*) AS total,
        count(*) FILTER (WHERE ${countedPairSql('s')}) AS counted
    FROM territory_counterparty_product s GROUP BY s."territoryId"),
 top AS (SELECT "territoryId", counted FROM per WHERE counted > 0 ORDER BY counted DESC, "territoryId" LIMIT 1)
 INSERT INTO territory_product_size
    (id, "totalRows", "countedPairs", "largestTerritoryId", "largestPairs", "measuredAt")
 SELECT 1, COALESCE(sum(total), 0), COALESCE(sum(counted), 0),
        (SELECT "territoryId" FROM top), COALESCE((SELECT counted FROM top), 0), now()
 FROM per
 ON CONFLICT (id) DO UPDATE SET "totalRows" = EXCLUDED."totalRows",
    "countedPairs" = EXCLUDED."countedPairs", "largestTerritoryId" = EXCLUDED."largestTerritoryId",
    "largestPairs" = EXCLUDED."largestPairs", "measuredAt" = EXCLUDED."measuredAt"`;

// The uniqueness table against the pair limit: counted by the background pass, a page view reads one row.
@Injectable()
export class ProductSizeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
    ) {}

    async measure(ctx: RequestContext): Promise<void> {
        await ctxQuery(this.connection, ctx, measureSql());
    }

    // null until the first background pass.
    async read(ctx: RequestContext): Promise<ProductSizeDto | null> {
        const all = (await this.scopes.resolve(ctx)).kind === 'all';
        const [row] = await ctxQueryBounded<Omit<ProductSizeDto, 'pairsLimit'>>(
            this.connection,
            ctx,
            `SELECT s."totalRows", s."countedPairs", s."largestPairs", s."measuredAt",
                    CASE WHEN $1::boolean THEN t.id::text END AS "largestTerritoryId",
                    CASE WHEN $1::boolean THEN t.name END AS "largestTerritoryName"
             FROM territory_product_size s LEFT JOIN territory t ON t.id = s."largestTerritoryId"
             WHERE s.id = 1`,
            [all],
            1,
        );
        return row ? { ...row, pairsLimit: MAX_PAIRS_PER_TERRITORY } : null;
    }
}
