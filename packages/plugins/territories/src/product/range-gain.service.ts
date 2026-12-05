import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { ctxQueryBounded, withAggregateLock } from 'shared';

import { EffectiveDateService } from '../effective-date.service';
import { Territory } from '../entities/territory.entity';
import { TerritoryRangeGainApplication } from '../entities/territory-range-gain-application.entity';
import { TerritoryReadService } from '../territory-read.service';
import { channelLockKey } from '../territory-member.service';
import { TerritoryRefusalError } from '../territory-errors';
import { TerritoryScopeService } from '../territory-scope.service';
import {
    MAX_CONFLICT_GROUPS,
    MAX_EFFECTIVE_PRODUCTS,
    MAX_PAIRS_PER_TERRITORY,
} from './product-limits';
import type { ProductListItemDto } from './product-list-preview.service';
import { normalizePaging } from './product-list-sql';
import type { ProductConflictDto } from './product-rule-types';
import { assertPairsWithinLimit, assertProductsWithinLimit } from './product-rule-validation';
import { ProductSliceService } from './product-slice.service';
import { RangeGainReadService } from './range-gain-read.service';
import { gainDigestSql } from './range-gain-sql';
import { ViolationDetectionService } from './violation-detection.service';

export interface RangeGainPreviewDto {
    effectiveDate: string;
    productCount: number;
    // Names the exact gained set; empty over a limit, where nothing can be applied.
    confirmation: string;
    conflictCount: number;
    conflicts: ProductConflictDto[];
    overProductsLimit: boolean;
    overPairsLimit: boolean;
    productsLimit: number;
    pairsLimit: number;
    items: ProductListItemDto[];
    totalItems: number;
}

export interface ApplyRangeGainInput {
    effectiveDate: string;
    confirmation: string;
}

export interface RangeGainAppliedDto {
    effectiveDate: string;
    productCount: number;
}

// The managed operation that adds gained products to a saved range, from the next plan period and never earlier.
@Injectable()
export class RangeGainService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly read: TerritoryReadService,
        private readonly gains: RangeGainReadService,
        private readonly slices: ProductSliceService,
        private readonly dates: EffectiveDateService,
        private readonly detection: ViolationDetectionService,
    ) {}

    async preview(
        ctx: RequestContext,
        territoryId: number,
        args: { search?: string | null; skip?: number | null; take?: number | null },
    ): Promise<RangeGainPreviewDto> {
        const paging = normalizePaging(args);
        if (!(await this.read.get(ctx, territoryId))) {
            throw new UserInputError('Territory not found');
        }
        const territory = await this.product(ctx, territoryId);
        const day = await this.dates.productBoundary(ctx, territory, null);
        const size = await this.gains.size(ctx, territoryId, day);
        const overProductsLimit = size.productsAfter > MAX_EFFECTIVE_PRODUCTS;
        const overPairsLimit = size.pairsAfter > MAX_PAIRS_PER_TERRITORY;
        const conflicts =
            overProductsLimit || overPairsLimit
                ? { items: [], total: 0 }
                : await this.gains.conflicts(ctx, territoryId, day);
        // Before the page: a change in between makes the confirmation older than the rows, so apply refuses.
        const confirmation =
            overProductsLimit || overPairsLimit
                ? ''
                : await this.gains.digest(ctx, territoryId, day);
        const page = await this.gains.list(ctx, territoryId, day, paging);
        return {
            effectiveDate: day,
            productCount: size.products,
            confirmation,
            conflictCount: conflicts.total,
            conflicts: conflicts.items.slice(0, MAX_CONFLICT_GROUPS),
            overProductsLimit,
            overPairsLimit,
            productsLimit: MAX_EFFECTIVE_PRODUCTS,
            pairsLimit: MAX_PAIRS_PER_TERRITORY,
            ...page,
        };
    }

    // Adds exactly the previewed set from the previewed day, or nothing.
    async apply(
        ctx: RequestContext,
        territoryId: number,
        expected: ApplyRangeGainInput,
    ): Promise<RangeGainAppliedDto> {
        const territory = await this.scopes.loadWritable(ctx, territoryId);
        if (territory.type !== 'product') {
            throw new UserInputError('Only a product territory has a range');
        }
        return withAggregateLock(this.connection, ctx, channelLockKey(territory.channelId), txCtx =>
            this.applyLocked(txCtx, territoryId, expected),
        );
    }

    private async applyLocked(
        ctx: RequestContext,
        territoryId: number,
        expected: ApplyRangeGainInput,
    ): Promise<RangeGainAppliedDto> {
        const fresh = await this.product(ctx, territoryId);
        if (fresh.status !== 'active') throw new TerritoryRefusalError('territoryInactive');
        const day = await this.dates.productBoundary(ctx, fresh, null);
        if (day !== expected.effectiveDate) throw new TerritoryRefusalError('rangeGainChanged');
        const size = await this.gains.size(ctx, territoryId, day);
        if (size.products === 0) throw new TerritoryRefusalError('rangeGainNothing');
        assertProductsWithinLimit(size.productsAfter);
        assertPairsWithinLimit(size.pairsAfter);
        const { ids, digest } = await this.insert(ctx, territoryId, day);
        // Taken from the written rows: a classification change since the preview rolls all of it back.
        if (digest !== expected.confirmation) {
            throw new TerritoryRefusalError('rangeGainChanged');
        }
        await this.slices.refresh(ctx, territoryId, null);
        await this.connection.getRepository(ctx, TerritoryRangeGainApplication).save(
            new TerritoryRangeGainApplication({
                territoryId,
                effectiveFrom: day,
                productCount: ids.length,
                productIds: ids,
            }),
        );
        // Inside the same transaction: a failed recheck rolls the write back, never reports failure after it.
        await this.detection.detect(ctx, territoryId);
        return { effectiveDate: day, productCount: ids.length };
    }

    private async insert(
        ctx: RequestContext,
        territoryId: number,
        day: string,
    ): Promise<{ ids: number[]; digest: string }> {
        const { cte, params, territoryRef } = await this.gains.build(ctx, territoryId, day);
        const [row] = await ctxQueryBounded<{ ids: number[]; digest: string }>(
            this.connection,
            ctx,
            `WITH ${cte}, added AS (
                INSERT INTO territory_product_range ("territoryId", "productId", "validFrom", "validTo")
                SELECT ${territoryRef}::int, "productId", "validFrom", "validTo" FROM gain_range
                RETURNING "productId", "validFrom", "validTo")
             SELECT ARRAY(SELECT DISTINCT "productId" FROM added ORDER BY 1) AS ids,
                    ${gainDigestSql('added')} AS digest`,
            params.values,
            1,
        );
        return row;
    }

    private product(ctx: RequestContext, territoryId: number): Promise<Territory> {
        return this.connection
            .getRepository(ctx, Territory)
            .findOneByOrFail({ id: territoryId, type: 'product' });
    }
}
