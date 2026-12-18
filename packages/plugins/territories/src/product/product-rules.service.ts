import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import {
    withAggregateLock,
    planRuleChange,
    type StoredRule,
    normalizeRules,
    type ProductRuleInput,
    ruleHistory,
    rulesFrom,
} from 'shared';

import { todayIso } from '../date-rules';
import { EffectiveDateService } from '../effective-date.service';
import { Territory } from '../entities/territory.entity';
import { TerritoryProductRule } from '../entities/territory-product-rule.entity';
import { TerritoryReadService } from '../territory-read.service';
import { channelLockKey } from '../member-limits';
import { TerritoryScopeService } from '../territory-scope.service';
import {
    MAX_CONFLICT_GROUPS,
    MAX_EFFECTIVE_PRODUCTS,
    MAX_PAIRS_PER_TERRITORY,
} from './product-limits';
import { ProductListPreviewService, type ProductListItemDto } from './product-list-preview.service';
import { assertRuleShapes } from '../product-scope/scope-pin-rules';
import { ScopePinService } from '../product-scope/scope-pin.service';
import { ProductRangeService } from './product-range.service';
import { ProductRuleRowsService } from './product-rule-rows.service';
import { assertPairsWithinLimit, assertProductsWithinLimit } from './product-rule-validation';
import type { ProductRulesPreviewDto, TerritoryProductRuleDto } from './product-rule-types';
import { ProductSliceService } from './product-slice.service';

const toDto = (row: TerritoryProductRule): TerritoryProductRuleDto => ({
    id: String(row.id),
    uuid: row.uuid,
    territoryId: String(row.territoryId),
    exclude: row.exclude,
    validFrom: row.validFrom,
    validTo: row.validTo,
    filter: row.filter,
    productScopeUuid: row.productScopeUuid,
    scopeVersion: row.scopeVersion,
});

const toStored = (row: TerritoryProductRule): StoredRule => ({
    id: Number(row.id),
    exclude: row.exclude,
    validFrom: row.validFrom,
    validTo: row.validTo,
    filter: row.filter,
    productScopeUuid: row.productScopeUuid,
    scopeVersion: row.scopeVersion,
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
        private readonly pins: ScopePinService,
        private readonly ruleRows: ProductRuleRowsService,
    ) {}

    async list(
        ctx: RequestContext,
        territoryId: number,
        includeClosed: boolean,
    ): Promise<TerritoryProductRuleDto[]> {
        if (!(await this.read.get(ctx, territoryId))) return [];
        const repo = this.connection.getRepository(ctx, TerritoryProductRule);
        const rows = includeClosed
            ? await ruleHistory(repo, 'territoryId', territoryId)
            : await rulesFrom(repo, 'territoryId', territoryId, todayIso());
        return rows.map(toDto);
    }

    async preview(
        ctx: RequestContext,
        territoryId: number,
        inputs: readonly ProductRuleInput[],
    ): Promise<ProductRulesPreviewDto> {
        await this.writableProduct(ctx, territoryId);
        const day = this.dates.today();
        const change = planRuleChange(
            (await this.stored(ctx, territoryId, day)).map(toStored),
            this.normalized(inputs),
            day,
        );
        await this.pins.assertPinnable(ctx, change.added, false);
        const rows = await this.ruleRows.expand(ctx, change.rows);
        const measure = await this.ranges.measure(ctx, territoryId, rows, day);
        const conflicts = await this.ranges.conflicts(ctx, territoryId, rows, day);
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
        await this.writableProduct(ctx, territoryId);
        const paging = this.lists.paging(args);
        const day = this.dates.today();
        const change = planRuleChange(
            (await this.stored(ctx, territoryId, day)).map(toStored),
            this.normalized(inputs),
            day,
        );
        await this.pins.assertPinnable(ctx, change.added, false);
        const rows = await this.ruleRows.expand(ctx, change.rows);
        return this.lists.list(ctx, territoryId, rows, day, paging);
    }

    async set(
        ctx: RequestContext,
        territoryId: number,
        inputs: readonly ProductRuleInput[],
    ): Promise<TerritoryProductRuleDto[]> {
        const territory = await this.writableProduct(ctx, territoryId);
        const normalized = this.normalized(inputs);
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
                const day = this.dates.today();
                const stored = await this.stored(txCtx, territoryId, day);
                const change = planRuleChange(stored.map(toStored), normalized, day);
                await this.pins.assertPinnable(txCtx, change.added, true);
                const rows = await this.ruleRows.expand(txCtx, change.rows);
                const measure = await this.ranges.measure(txCtx, territoryId, rows, day);
                assertProductsWithinLimit(measure.effectiveProducts);
                assertPairsWithinLimit(measure.pairs);
                const repo = this.connection.getRepository(txCtx, TerritoryProductRule);
                for (const closed of change.closed) {
                    await repo.update({ id: closed.id }, { validTo: closed.validTo });
                }
                const saved = await repo.save(
                    change.added.map(
                        input =>
                            new TerritoryProductRule({
                                territoryId,
                                exclude: input.exclude,
                                validFrom: day,
                                validTo: input.validTo ?? null,
                                filter: input.filter,
                                productScopeUuid: input.productScopeUuid ?? null,
                                scopeVersion: input.scopeVersion ?? null,
                            }),
                    ),
                );
                await this.ranges.rebuild(txCtx, territoryId, rows, day);
                await this.slices.refresh(txCtx, territoryId, null);
                const kept = stored.filter(rule => change.kept.includes(Number(rule.id)));
                return [...kept, ...saved].map(toDto);
            },
        );
    }

    private normalized(inputs: readonly ProductRuleInput[]): ProductRuleInput[] {
        assertRuleShapes(inputs);
        return normalizeRules(inputs, 'The territory', true);
    }

    private async stored(
        ctx: RequestContext,
        territoryId: number,
        day: string,
    ): Promise<TerritoryProductRule[]> {
        const repo = this.connection.getRepository(ctx, TerritoryProductRule);
        return rulesFrom(repo, 'territoryId', territoryId, day);
    }

    private async writableProduct(ctx: RequestContext, territoryId: number): Promise<Territory> {
        const territory = await this.scopes.loadWritable(ctx, territoryId);
        if (territory.type !== 'product') {
            throw new UserInputError('Rules belong to product territories only');
        }
        return territory;
    }
}
