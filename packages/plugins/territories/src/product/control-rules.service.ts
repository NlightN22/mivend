import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import {
    withAggregateLock,
    assertIsoDay,
    type ProductRuleInput,
    type ProductRuleRow,
    normalizeRules,
    planRuleChange,
    type StoredRule,
    ruleHistory,
    rulesFrom,
} from 'shared';

import { todayIso } from '../date-rules';
import { SalesChannel } from '../entities/sales-channel.entity';
import { TerritoryProductControlRule } from '../entities/territory-product-control-rule.entity';
import { channelLockKey } from '../territory-member.service';
import { ControlRefreshService } from './control-refresh.service';
import { ControlUncoveredService } from './control-uncovered.service';
import { MAX_EFFECTIVE_PRODUCTS } from './product-limits';
import { ProductListPreviewService, type ProductListItemDto } from './product-list-preview.service';
import { ProductRangeService } from './product-range.service';
import { CONTROL_RANGE } from './product-rule-sql';
import { assertProductsWithinLimit } from './product-rule-validation';

export interface ProductControlRuleDto {
    id: string;
    uuid: string;
    channelId: string;
    exclude: boolean;
    validFrom: string;
    validTo: string | null;
    filter: ProductRuleRow['filter'];
}

export interface ProductControlPreviewDto {
    effectiveProducts: number;
    productsLimit: number;
    overProductsLimit: boolean;
    // Null when the draft is over the products limit: the pairs are then not computed.
    uncoveredPairs: number | null;
}

const toDto = (row: TerritoryProductControlRule): ProductControlRuleDto => ({
    id: String(row.id),
    uuid: row.uuid,
    channelId: String(row.channelId),
    exclude: row.exclude,
    validFrom: row.validFrom,
    validTo: row.validTo,
    filter: row.filter,
});

const toStored = (row: TerritoryProductControlRule): StoredRule => ({
    id: Number(row.id),
    exclude: row.exclude,
    validFrom: row.validFrom,
    validTo: row.validTo,
    filter: row.filter,
});

// The controlled product range of a channel: versioned rules like a territory range, rebuilt into the control range.
@Injectable()
export class ControlRulesService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly ranges: ProductRangeService,
        private readonly lists: ProductListPreviewService,
        private readonly uncovered: ControlUncoveredService,
        private readonly refresh: ControlRefreshService,
    ) {}

    async list(
        ctx: RequestContext,
        channelId: number,
        includeClosed: boolean,
    ): Promise<ProductControlRuleDto[]> {
        const repo = this.connection.getRepository(ctx, TerritoryProductControlRule);
        const rows = includeClosed
            ? await ruleHistory(repo, 'channelId', channelId)
            : await rulesFrom(repo, 'channelId', channelId, todayIso());
        return rows.map(toDto);
    }

    async preview(
        ctx: RequestContext,
        channelId: number,
        inputs: readonly ProductRuleInput[],
        validFromInput?: string | null,
    ): Promise<ProductControlPreviewDto> {
        await this.channel(ctx, channelId);
        const day = assertIsoDay(validFromInput ?? todayIso(), 'validFrom');
        const change = planRuleChange(
            (await this.stored(ctx, channelId, day)).map(toStored),
            normalizeRules(inputs),
            day,
        );
        const effectiveProducts = await this.ranges.countProducts(
            ctx,
            channelId,
            change.rows,
            day,
            CONTROL_RANGE,
        );
        const over = effectiveProducts > MAX_EFFECTIVE_PRODUCTS;
        return {
            effectiveProducts,
            productsLimit: MAX_EFFECTIVE_PRODUCTS,
            overProductsLimit: over,
            uncoveredPairs: over
                ? null
                : await this.uncovered.draftPairs(ctx, channelId, change.rows, day),
        };
    }

    async previewList(
        ctx: RequestContext,
        channelId: number,
        inputs: readonly ProductRuleInput[],
        args: {
            validFrom?: string | null;
            search?: string | null;
            skip?: number | null;
            take?: number | null;
        },
    ): Promise<{ items: ProductListItemDto[]; totalItems: number }> {
        await this.channel(ctx, channelId);
        const paging = this.lists.paging(args);
        const day = assertIsoDay(args.validFrom ?? todayIso(), 'validFrom');
        const change = planRuleChange(
            (await this.stored(ctx, channelId, day)).map(toStored),
            normalizeRules(inputs),
            day,
        );
        return this.lists.list(ctx, channelId, change.rows, day, paging, CONTROL_RANGE);
    }

    async set(
        ctx: RequestContext,
        channelId: number,
        inputs: readonly ProductRuleInput[],
        validFromInput?: string | null,
    ): Promise<ProductControlRuleDto[]> {
        const day = assertIsoDay(validFromInput ?? todayIso(), 'validFrom');
        const normalized = normalizeRules(inputs);
        return withAggregateLock(this.connection, ctx, channelLockKey(channelId), async txCtx => {
            await this.channel(txCtx, channelId);
            const stored = await this.stored(txCtx, channelId, day);
            const change = planRuleChange(stored.map(toStored), normalized, day);
            const products = await this.ranges.countProducts(
                txCtx,
                channelId,
                change.rows,
                day,
                CONTROL_RANGE,
            );
            assertProductsWithinLimit(products);
            const repo = this.connection.getRepository(txCtx, TerritoryProductControlRule);
            for (const closed of change.closed) {
                await repo.update({ id: closed.id }, { validTo: closed.validTo });
            }
            const saved = await repo.save(
                change.added.map(
                    input =>
                        new TerritoryProductControlRule({
                            channelId,
                            exclude: input.exclude,
                            validFrom: day,
                            validTo: input.validTo ?? null,
                            filter: input.filter,
                        }),
                ),
            );
            await this.ranges.rebuild(txCtx, channelId, change.rows, day, CONTROL_RANGE);
            await this.refresh.clearFailure(txCtx, channelId);
            const kept = stored.filter(rule => change.kept.includes(Number(rule.id)));
            return [...kept, ...saved].map(toDto);
        });
    }

    private stored(
        ctx: RequestContext,
        channelId: number,
        day: string,
    ): Promise<TerritoryProductControlRule[]> {
        const repo = this.connection.getRepository(ctx, TerritoryProductControlRule);
        return rulesFrom(repo, 'channelId', channelId, day);
    }

    private async channel(ctx: RequestContext, channelId: number): Promise<void> {
        const channel = await this.connection
            .getRepository(ctx, SalesChannel)
            .findOneBy({ id: channelId });
        if (!channel) throw new EntityNotFoundError('SalesChannel', String(channelId));
        if (!channel.active) throw new UserInputError('The sales channel is not active');
    }
}
