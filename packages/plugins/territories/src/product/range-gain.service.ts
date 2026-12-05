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
import { ViolationDetectionService } from './violation-detection.service';

export interface RangeGainPreviewDto {
    effectiveDate: string;
    productCount: number;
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
        const page = await this.gains.list(ctx, territoryId, day, paging);
        return {
            effectiveDate: day,
            productCount: size.products,
            conflictCount: conflicts.total,
            conflicts: conflicts.items.slice(0, MAX_CONFLICT_GROUPS),
            overProductsLimit,
            overPairsLimit,
            productsLimit: MAX_EFFECTIVE_PRODUCTS,
            pairsLimit: MAX_PAIRS_PER_TERRITORY,
            ...page,
        };
    }

    // Adds exactly the previewed number of products from the previewed day, or nothing.
    async apply(
        ctx: RequestContext,
        territoryId: number,
        expected: ApplyRangeGainInput,
    ): Promise<ApplyRangeGainInput> {
        const territory = await this.scopes.loadWritable(ctx, territoryId);
        if (territory.type !== 'product') {
            throw new UserInputError('Only a product territory has a range');
        }
        const applied = await withAggregateLock(
            this.connection,
            ctx,
            channelLockKey(territory.channelId),
            txCtx => this.applyLocked(txCtx, territoryId, expected),
        );
        // Closes the violation at once; the scheduled detection repeats it anyway.
        await this.detection.detect(ctx, territoryId);
        return applied;
    }

    private async applyLocked(
        ctx: RequestContext,
        territoryId: number,
        expected: ApplyRangeGainInput,
    ): Promise<ApplyRangeGainInput> {
        const fresh = await this.product(ctx, territoryId);
        if (fresh.status !== 'active') throw new TerritoryRefusalError('territoryInactive');
        const day = await this.dates.productBoundary(ctx, fresh, null);
        if (day !== expected.effectiveDate) throw new TerritoryRefusalError('rangeGainChanged');
        const size = await this.gains.size(ctx, territoryId, day);
        if (size.products === 0) throw new TerritoryRefusalError('rangeGainNothing');
        assertProductsWithinLimit(size.productsAfter);
        assertPairsWithinLimit(size.pairsAfter);
        const ids = await this.insert(ctx, territoryId, day);
        // Counted on what was written: a classification change between preview and write rolls all of it back.
        if (ids.length !== expected.productCount) {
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
        return { effectiveDate: day, productCount: ids.length };
    }

    private async insert(ctx: RequestContext, territoryId: number, day: string): Promise<number[]> {
        const { cte, params, territoryRef } = await this.gains.build(ctx, territoryId, day);
        const rows = await ctxQueryBounded<{ productId: number }>(
            this.connection,
            ctx,
            `WITH ${cte}, added AS (
                INSERT INTO territory_product_range ("territoryId", "productId", "validFrom", "validTo")
                SELECT ${territoryRef}::int, "productId", "validFrom", "validTo" FROM gain_range
                RETURNING "productId")
             SELECT DISTINCT "productId" FROM added ORDER BY "productId"`,
            params.values,
            MAX_EFFECTIVE_PRODUCTS,
        );
        return rows.map(row => row.productId);
    }

    private product(ctx: RequestContext, territoryId: number): Promise<Territory> {
        return this.connection
            .getRepository(ctx, Territory)
            .findOneByOrFail({ id: territoryId, type: 'product' });
    }
}
