import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded, SqlParams } from 'shared';

import {
    assertNoConflicts,
    isExclusionViolation,
    overlapBackstopError,
} from './product-conflict-rules';
import { MAX_PAIRS_PER_TERRITORY } from './product-limits';
import { TerritoryRangeChange } from '../entities/territory-range-change.entity';
import { gainedPairs, type RangeGain, type SlicePair } from './range-gain';
import { ProductRangeService, type ConflictGroups } from './product-range.service';
import { countedPairSql, pairsSelectSql } from './product-rule-sql';
import { assertPairsWithinLimit } from './product-rule-validation';

const STORED_RANGE = (territoryRef: string): string =>
    `(SELECT "productId", "validFrom", "validTo" FROM territory_product_range WHERE "territoryId" = ${territoryRef})`;

// Every counterparty ever linked to the partners: their pair rows are rebuilt together.
const partnersCounterpartiesSql = (partnersRef: string): string =>
    `(SELECT "counterpartyId" FROM partner_counterparty WHERE "partnerId" = ANY(${partnersRef}::int[]))`;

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
        partnerIds: readonly number[] | null,
    ): Promise<void> {
        const params = new SqlParams();
        const territoryRef = params.add(territoryId);
        const idsRef = partnerIds ? partnersCounterpartiesSql(params.add([...partnerIds])) : null;
        const extra = idsRef ? ` AND m."counterpartyId" IN ${idsRef}` : '';
        const cand = `cand AS (${pairsSelectSql(STORED_RANGE(territoryRef), territoryRef, extra)})`;
        const deleted = await ctxQuery<[SlicePair[], number]>(
            this.connection,
            ctx,
            `DELETE FROM territory_counterparty_product WHERE "territoryId" = ${territoryRef}${
                idsRef ? ` AND "counterpartyId" IN ${idsRef}` : ''
            } RETURNING "counterpartyId", "productId", "validFrom"::text AS "validFrom", "validTo"::text AS "validTo"`,
            params.values,
        );
        const found = await this.ranges.conflictRows(ctx, cand, params.values);
        assertNoConflicts(found.items, found.total);
        await this.assertPairLimit(ctx, cand, params.values, territoryRef, idsRef);
        let inserted: SlicePair[];
        try {
            inserted = await ctxQuery<SlicePair[]>(
                this.connection,
                ctx,
                `WITH ${cand}
                 INSERT INTO territory_counterparty_product
                   ("counterpartyId", "channelId", "productId", "territoryId", "validFrom", "validTo")
                 SELECT "counterpartyId", "channelId", "productId", "territoryId", "validFrom", "validTo" FROM cand
                 RETURNING "counterpartyId", "productId", "validFrom"::text AS "validFrom", "validTo"::text AS "validTo"`,
                params.values,
            );
        } catch (error) {
            if (isExclusionViolation(error)) throw overlapBackstopError();
            throw error;
        }
        const gained = gainedPairs(deleted[0], inserted);
        if (gained) await this.recordGain(ctx, territoryId, gained);
    }

    private async recordGain(
        ctx: RequestContext,
        territoryId: number,
        gained: RangeGain,
    ): Promise<void> {
        const [territory] = await ctxQueryBounded<{ channelId: number }>(
            this.connection,
            ctx,
            `SELECT "channelId" FROM territory WHERE "id" = $1`,
            [territoryId],
            1,
        );
        await this.connection.getRepository(ctx, TerritoryRangeChange).save(
            new TerritoryRangeChange({
                territoryId,
                channelId: territory.channelId,
                effectiveFrom: gained.from,
                pairs: gained.pairs,
                counterpartyIds: gained.counterpartyIds,
                productIds: gained.productIds,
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
                            idsRef ? ` AND "counterpartyId" NOT IN ${idsRef}` : ''
                        } LIMIT ${MAX_PAIRS_PER_TERRITORY + 1}) b))::int AS n`,
            values,
            1,
        );
        assertPairsWithinLimit(row.n);
    }
}
