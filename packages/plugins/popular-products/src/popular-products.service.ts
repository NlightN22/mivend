import { Injectable } from '@nestjs/common';
import { Product, RequestContext, TransactionalConnection } from '@vendure/core';

import { PopularRankingService } from './popular-ranking.service';
import { StockScopedIdsService } from './stock-scoped-ids.service';

const DEFAULT_TAKE = 12;

@Injectable()
export class PopularProductsService {
    constructor(
        private connection: TransactionalConnection,
        private ranking: PopularRankingService,
        private scopedIds: StockScopedIdsService,
    ) {}

    // Returns ids only: the caller hydrates them via Vendure's `products` query,
    // so the product type is not duplicated here.
    async getPopularProductIds(ctx: RequestContext, take?: number): Promise<string[]> {
        const ranked = await this.ranking.candidates(ctx);
        if (ranked.length === 0) return [];
        const query = this.connection
            .getRepository(ctx, Product)
            .createQueryBuilder('product')
            .select('product.id', 'productId')
            .where('product.id = ANY(:ranked)', { ranked })
            .orderBy('array_position(:ranked::int[], product.id)');
        return this.scopedIds.run(ctx, this.scopedIds.clampTake(take, DEFAULT_TAKE), query);
    }
}
