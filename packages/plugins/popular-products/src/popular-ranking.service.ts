import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { OrderLine, RequestContext, TransactionalConnection } from '@vendure/core';

import { PopularRanking } from './entities/popular-ranking.entity';
import { POPULAR_PRODUCTS_OPTIONS, type PopularProductsOptions } from './types';
import { IN_CHANNEL_SQL } from './stock-scoped-ids.service';

// Exclusion list must match myOrders in packages/plugins/erp-order/src/erp-order.resolver.ts;
// otherwise popularity ranking and the order history disagree on what counts as a sale.
const EXCLUDED_STATES = ['AddingItems', 'Cancelled'];

// Popular is ranked among the top sellers of the channel before the stock filter: a branch with
// few of them in stock sees a shorter list, so the pool is wide.
const CANDIDATES = 2000;
export const RANKING_TTL_MS = 60 * 60_000;
// Only orders of the last 12 months count: the all-time aggregate over every order line took seconds.
const RANKING_WINDOW_MONTHS = 12;

@Injectable()
export class PopularRankingService {
    private readonly logger = new Logger(PopularRankingService.name);
    private refreshing = new Map<number, Promise<number[]>>();

    private readonly ttlMs: number;

    constructor(
        private connection: TransactionalConnection,
        @Optional() @Inject(POPULAR_PRODUCTS_OPTIONS) options?: PopularProductsOptions,
    ) {
        this.ttlMs = options?.rankingTtlMs ?? RANKING_TTL_MS;
    }

    // A stored ranking is served at once, even an expired one; the refresh runs behind the response.
    async candidates(ctx: RequestContext): Promise<number[]> {
        const channelId = Number(ctx.channelId);
        const stored = await this.connection
            .getRepository(ctx, PopularRanking)
            .findOne({ where: { channelId } });
        if (!stored) return this.refresh(ctx, channelId);
        if (Date.now() - stored.computedAt.getTime() >= this.ttlMs) {
            this.refresh(ctx, channelId).catch(error =>
                this.logger.error(
                    `Popular ranking refresh failed for channel ${channelId}`,
                    error instanceof Error ? error.stack : String(error),
                ),
            );
        }
        return stored.productIds;
    }

    // The ranking is recomputed from the orders and written in one statement, so concurrent
    // refreshes from several processes end with the same data; the map saves the duplicates in one.
    private refresh(ctx: RequestContext, channelId: number): Promise<number[]> {
        const running = this.refreshing.get(channelId);
        if (running) return running;
        const job = this.compute(ctx, channelId).finally(() => this.refreshing.delete(channelId));
        this.refreshing.set(channelId, job);
        return job;
    }

    private async compute(ctx: RequestContext, channelId: number): Promise<number[]> {
        const ids = await this.loadRanking(ctx, channelId);
        const repo = this.connection.getRepository(ctx, PopularRanking);
        await repo
            .createQueryBuilder()
            .insert()
            .into(repo.target)
            .values({ channelId, productIds: ids, computedAt: () => 'now()' })
            .orUpdate(['productIds', 'computedAt', 'updatedAt'], ['channelId'])
            .execute();
        return ids;
    }

    private async loadRanking(ctx: RequestContext, channelId: number): Promise<number[]> {
        const rows = await this.connection
            .getRepository(ctx, OrderLine)
            .createQueryBuilder('line')
            .innerJoin('line.order', 'order')
            .innerJoin('line.productVariant', 'variant')
            .innerJoin('variant.product', 'product')
            .where('order.state NOT IN (:...excluded)', { excluded: EXCLUDED_STATES })
            .andWhere(
                `order.orderPlacedAt >= now() - make_interval(months => ${RANKING_WINDOW_MONTHS})`,
            )
            .andWhere('product.deletedAt IS NULL')
            .andWhere('product.enabled = true')
            .andWhere(IN_CHANNEL_SQL, { channelId })
            .select('variant.productId', 'productId')
            .addSelect('SUM(line.quantity)', 'totalQty')
            .groupBy('variant.productId')
            .orderBy('"totalQty"', 'DESC')
            .addOrderBy('variant.productId', 'ASC')
            .limit(CANDIDATES)
            .getRawMany<{ productId: number }>();
        return rows.map(row => Number(row.productId));
    }
}
