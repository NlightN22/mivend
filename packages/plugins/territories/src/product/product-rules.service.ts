import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { findBounded, withAggregateLock } from 'shared';
import { Brackets } from 'typeorm';

import { todayIso } from '../date-rules';
import { EffectiveDateService } from '../effective-date.service';
import { Territory } from '../entities/territory.entity';
import { TerritoryProductRule } from '../entities/territory-product-rule.entity';
import { TerritoryReadService } from '../territory-read.service';
import { channelLockKey } from '../territory-member.service';
import { TerritoryScopeService } from '../territory-scope.service';
import {
    MAX_CONFLICT_GROUPS,
    MAX_EFFECTIVE_PRODUCTS,
    MAX_PAIRS_PER_TERRITORY,
} from './product-limits';
import { ProductListPreviewService, type ProductListItemDto } from './product-list-preview.service';
import { ProductRangeService } from './product-range.service';
import { planRuleChange, type StoredRule } from './product-rule-versioning';
import {
    assertPairsWithinLimit,
    assertProductsWithinLimit,
    normalizeRules,
} from './product-rule-validation';
import type {
    ProductRuleInput,
    ProductRulesPreviewDto,
    TerritoryProductRuleDto,
} from './product-rule-types';
import { ProductSliceService } from './product-slice.service';

const RULE_CEILING = 2_000;

const toDto = (row: TerritoryProductRule): TerritoryProductRuleDto => ({
    id: String(row.id),
    uuid: row.uuid,
    territoryId: String(row.territoryId),
    exclude: row.exclude,
    validFrom: row.validFrom,
    validTo: row.validTo,
    filter: row.filter,
});

const toStored = (row: TerritoryProductRule): StoredRule => ({
    id: Number(row.id),
    exclude: row.exclude,
    validFrom: row.validFrom,
    validTo: row.validTo,
    filter: row.filter,
});

// Product rules of a product territory: versioned, previewed against the limits, and rebuilt into the range and the slices.
@Injectable()
export class ProductRulesService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly read: TerritoryReadService,
        private readonly ranges: ProductRangeService,
        private readonly slices: ProductSliceService,
        private readonly lists: ProductListPreviewService,
        private readonly dates: EffectiveDateService,
    ) {}

    async list(
        ctx: RequestContext,
        territoryId: number,
        includeClosed: boolean,
    ): Promise<TerritoryProductRuleDto[]> {
        if (!(await this.read.get(ctx, territoryId))) return [];
        const qb = this.connection
            .getRepository(ctx, TerritoryProductRule)
            .createQueryBuilder('r')
            .where('"r"."territoryId" = :territoryId', { territoryId })
            .orderBy('"r"."validFrom"', 'ASC')
            .addOrderBy('"r"."id"', 'ASC');
        if (!includeClosed) {
            qb.andWhere(
                new Brackets(w =>
                    w
                        .where('"r"."validTo" IS NULL')
                        // A rule closed before it started never applied.
                        .orWhere('"r"."validTo" > :today AND "r"."validTo" > "r"."validFrom"', {
                            today: todayIso(),
                        }),
                ),
            );
        }
        return (await qb.take(RULE_CEILING + 1).getMany()).slice(0, RULE_CEILING).map(toDto);
    }

    async preview(
        ctx: RequestContext,
        territoryId: number,
        inputs: readonly ProductRuleInput[],
    ): Promise<ProductRulesPreviewDto> {
        const territory = await this.writableProduct(ctx, territoryId);
        const day = await this.dates.productBoundary(ctx, territory, null);
        const change = planRuleChange(
            await this.stored(ctx, territoryId, day),
            normalizeRules(inputs),
            day,
        );
        const measure = await this.ranges.measure(ctx, territoryId, change.rows, day);
        const conflicts = await this.ranges.conflicts(ctx, territoryId, change.rows, day);
        return {
            effectiveDate: day,
            effectiveProducts: measure.effectiveProducts,
            pairs: measure.pairs,
            conflictCount: conflicts.total,
            productsLimit: MAX_EFFECTIVE_PRODUCTS,
            pairsLimit: MAX_PAIRS_PER_TERRITORY,
            overProductsLimit: measure.effectiveProducts > MAX_EFFECTIVE_PRODUCTS,
            overPairsLimit: measure.pairs > MAX_PAIRS_PER_TERRITORY,
            conflicts: conflicts.items.slice(0, MAX_CONFLICT_GROUPS),
        };
    }

    async previewList(
        ctx: RequestContext,
        territoryId: number,
        inputs: readonly ProductRuleInput[],
        args: {
            search?: string | null;
            skip?: number | null;
            take?: number | null;
        },
    ): Promise<{ items: ProductListItemDto[]; totalItems: number }> {
        const territory = await this.writableProduct(ctx, territoryId);
        const paging = this.lists.paging(args);
        const day = await this.dates.productBoundary(ctx, territory, null);
        const change = planRuleChange(
            await this.stored(ctx, territoryId, day),
            normalizeRules(inputs),
            day,
        );
        return this.lists.list(ctx, territoryId, change.rows, day, paging);
    }

    async set(
        ctx: RequestContext,
        territoryId: number,
        inputs: readonly ProductRuleInput[],
    ): Promise<TerritoryProductRuleDto[]> {
        const territory = await this.writableProduct(ctx, territoryId);
        const normalized = normalizeRules(inputs);
        return withAggregateLock(
            this.connection,
            ctx,
            channelLockKey(territory.channelId),
            async txCtx => {
                const fresh = await this.connection
                    .getRepository(txCtx, Territory)
                    .findOneByOrFail({ id: territoryId });
                if (fresh.status !== 'active')
                    throw new UserInputError('The territory is not active');
                const day = await this.dates.productBoundary(txCtx, fresh, null);
                const change = planRuleChange(
                    await this.stored(txCtx, territoryId, day),
                    normalized,
                    day,
                );
                const measure = await this.ranges.measure(txCtx, territoryId, change.rows, day);
                assertProductsWithinLimit(measure.effectiveProducts);
                assertPairsWithinLimit(measure.pairs);
                const repo = this.connection.getRepository(txCtx, TerritoryProductRule);
                for (const closed of change.closed) {
                    await repo.update({ id: closed.id }, { validTo: closed.validTo });
                }
                const saved = await repo.save(
                    normalized.map(
                        input =>
                            new TerritoryProductRule({
                                territoryId,
                                exclude: input.exclude,
                                validFrom: day,
                                validTo: input.validTo ?? null,
                                filter: input.filter,
                            }),
                    ),
                );
                await this.ranges.rebuild(txCtx, territoryId, change.rows, day);
                await this.slices.refresh(txCtx, territoryId, null);
                return saved.map(toDto);
            },
        );
    }

    private stored(ctx: RequestContext, territoryId: number, day: string): Promise<StoredRule[]> {
        return findBounded(
            this.connection.getRepository(ctx, TerritoryProductRule),
            { where: { territoryId } },
            RULE_CEILING,
        ).then(rows => rows.filter(row => row.validTo === null || row.validTo > day).map(toStored));
    }

    private async writableProduct(ctx: RequestContext, territoryId: number): Promise<Territory> {
        const territory = await this.scopes.loadWritable(ctx, territoryId);
        if (territory.type !== 'product') {
            throw new UserInputError('Rules belong to product territories only');
        }
        return territory;
    }
}
