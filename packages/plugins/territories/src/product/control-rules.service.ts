import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { findBounded, withAggregateLock } from 'shared';
import { Brackets } from 'typeorm';

import { assertIsoDay, todayIso } from '../date-rules';
import { SalesChannel } from '../entities/sales-channel.entity';
import { TerritoryProductControlRule } from '../entities/territory-product-control-rule.entity';
import { channelLockKey } from '../territory-member.service';
import { ControlUncoveredService } from './control-uncovered.service';
import { MAX_EFFECTIVE_PRODUCTS } from './product-limits';
import { ProductListPreviewService, type ProductListItemDto } from './product-list-preview.service';
import { ProductRangeService } from './product-range.service';
import { CONTROL_RANGE } from './product-rule-sql';
import type { ProductRuleInput, ProductRuleRow } from './product-rule-types';
import { assertProductsWithinLimit, normalizeRules } from './product-rule-validation';
import { planRuleChange, type StoredRule } from './product-rule-versioning';

const RULE_CEILING = 2_000;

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
    ) {}

    async list(
        ctx: RequestContext,
        channelId: number,
        includeClosed: boolean,
    ): Promise<ProductControlRuleDto[]> {
        const qb = this.connection
            .getRepository(ctx, TerritoryProductControlRule)
            .createQueryBuilder('r')
            .where('"r"."channelId" = :channelId', { channelId })
            .orderBy('"r"."validFrom"', 'ASC')
            .addOrderBy('"r"."id"', 'ASC');
        if (!includeClosed) {
            qb.andWhere(
                new Brackets(w =>
                    w
                        .where('"r"."validTo" IS NULL')
                        .orWhere('"r"."validTo" > :today', { today: todayIso() }),
                ),
            );
        }
        return (await qb.take(RULE_CEILING + 1).getMany()).slice(0, RULE_CEILING).map(toDto);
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
            await this.stored(ctx, channelId, day),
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
            await this.stored(ctx, channelId, day),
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
            const change = planRuleChange(
                await this.stored(txCtx, channelId, day),
                normalized,
                day,
            );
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
                normalized.map(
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
            return saved.map(toDto);
        });
    }

    private stored(ctx: RequestContext, channelId: number, day: string): Promise<StoredRule[]> {
        return findBounded(
            this.connection.getRepository(ctx, TerritoryProductControlRule),
            { where: { channelId } },
            RULE_CEILING,
        ).then(rows => rows.filter(row => row.validTo === null || row.validTo > day).map(toStored));
    }

    private async channel(ctx: RequestContext, channelId: number): Promise<void> {
        const channel = await this.connection
            .getRepository(ctx, SalesChannel)
            .findOneBy({ id: channelId });
        if (!channel) throw new EntityNotFoundError('SalesChannel', String(channelId));
        if (!channel.active) throw new UserInputError('The sales channel is not active');
    }
}
