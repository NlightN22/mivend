import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

import {
    assertNoConflicts,
    isExclusionViolation,
    overlapBackstopError,
} from './product-conflict-rules';
import { MAX_PAIRS_PER_TERRITORY } from './product-limits';
import { TerritoryRangeChange } from '../entities/territory-range-change.entity';
import { ProductRangeService, type ConflictGroups } from './product-range.service';
import { countedPairSql, pairsSelectSql, SqlParams } from './product-rule-sql';
import { assertPairsWithinLimit } from './product-rule-validation';

const STORED_RANGE = (territoryRef: string): string =>
    `(SELECT "productId", "validFrom", "validTo" FROM territory_product_range WHERE "territoryId" = ${territoryRef})`;

// The uniqueness table of a product territory: member periods crossed with range periods.
@Injectable()
export class ProductSliceService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly ranges: ProductRangeService,
    ) {}

    // The caller holds the channel lock inside a transaction; it reads the members and the range under it.
    async refresh(
        ctx: RequestContext,
        territoryId: number,
        counterpartyIds: readonly number[] | null,
    ): Promise<void> {
        const params = new SqlParams();
        const territoryRef = params.add(territoryId);
        const idsRef = counterpartyIds ? params.add([...counterpartyIds]) : null;
        const extra = idsRef ? ` AND m."counterpartyId" = ANY(${idsRef}::int[])` : '';
        const cand = `cand AS (${pairsSelectSql(STORED_RANGE(territoryRef), territoryRef, extra)})`;
        const gained = await this.gainedPairs(ctx, cand, params.values);
        await ctxQuery(
            this.connection,
            ctx,
            `DELETE FROM territory_counterparty_product WHERE "territoryId" = ${territoryRef}${
                idsRef ? ` AND "counterpartyId" = ANY(${idsRef}::int[])` : ''
            }`,
            params.values,
        );
        const found = await this.ranges.conflictRows(ctx, cand, params.values);
        assertNoConflicts(found.items, found.total);
        await this.assertPairLimit(ctx, cand, params.values, territoryRef, idsRef);
        try {
            await ctxQuery(
                this.connection,
                ctx,
                `WITH ${cand}
                 INSERT INTO territory_counterparty_product
                   ("counterpartyId", "channelId", "productId", "territoryId", "validFrom", "validTo")
                 SELECT "counterpartyId", "channelId", "productId", "territoryId", "validFrom", "validTo" FROM cand`,
                params.values,
            );
        } catch (error) {
            if (isExclusionViolation(error)) throw overlapBackstopError();
            throw error;
        }
        if (gained.pairs > 0) await this.recordGain(ctx, territoryId, gained);
    }

    // Pairs of the new slices that the stored ones do not already cover: what the territory takes over from a primary one.
    private async gainedPairs(
        ctx: RequestContext,
        cand: string,
        values: unknown[],
    ): Promise<{ from: string; pairs: number; channelId: number }> {
        const [row] = await ctxQueryBounded<{
            from: string | null;
            pairs: number;
            channelId: number | null;
        }>(
            this.connection,
            ctx,
            `WITH ${cand}
             SELECT min(c."validFrom")::text AS "from", count(*)::int AS pairs, min(c."channelId") AS "channelId"
             FROM cand c
             WHERE NOT EXISTS (
                SELECT 1 FROM territory_counterparty_product x
                WHERE x."territoryId" = c."territoryId" AND x."counterpartyId" = c."counterpartyId"
                  AND x."productId" = c."productId" AND x."validFrom" <= c."validFrom"
                  AND (x."validTo" IS NULL OR (c."validTo" IS NOT NULL AND x."validTo" >= c."validTo")))`,
            values,
            1,
        );
        return { from: row.from ?? '', pairs: row.pairs, channelId: row.channelId ?? 0 };
    }

    private async recordGain(
        ctx: RequestContext,
        territoryId: number,
        gained: { from: string; pairs: number; channelId: number },
    ): Promise<void> {
        await this.connection.getRepository(ctx, TerritoryRangeChange).save(
            new TerritoryRangeChange({
                territoryId,
                channelId: gained.channelId,
                effectiveFrom: gained.from,
                pairs: gained.pairs,
            }),
        );
    }

    currentConflicts(ctx: RequestContext, territoryId: number): Promise<ConflictGroups> {
        const params = new SqlParams();
        const territoryRef = params.add(territoryId);
        const cand = `cand AS (${pairsSelectSql(STORED_RANGE(territoryRef), territoryRef)})`;
        return this.ranges.conflictRows(ctx, cand, params.values);
    }

    private async assertPairLimit(
        ctx: RequestContext,
        cand: string,
        values: unknown[],
        territoryRef: string,
        idsRef: string | null,
    ): Promise<void> {
        const [row] = await ctxQueryBounded<{ n: number }>(
            this.connection,
            ctx,
            `WITH ${cand}
             SELECT ((SELECT count(*) FROM (SELECT 1 FROM cand WHERE ${countedPairSql('cand')} LIMIT ${MAX_PAIRS_PER_TERRITORY + 1}) a)
                   + (SELECT count(*) FROM (SELECT 1 FROM territory_counterparty_product
                        WHERE "territoryId" = ${territoryRef} AND ${countedPairSql('territory_counterparty_product')}${
                            idsRef ? ` AND "counterpartyId" <> ALL(${idsRef}::int[])` : ''
                        } LIMIT ${MAX_PAIRS_PER_TERRITORY + 1}) b))::int AS n`,
            values,
            1,
        );
        assertPairsWithinLimit(row.n);
    }
}
