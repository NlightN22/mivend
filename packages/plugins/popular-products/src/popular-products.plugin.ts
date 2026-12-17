import { ReservationPlugin } from '@mivend/plugin-reservation';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';

import { PopularRanking } from './entities/popular-ranking.entity';
import { PopularRankingService } from './popular-ranking.service';
import { StockScopedIdsService } from './stock-scoped-ids.service';
import { HomeWidgetIdsService } from './home-widget-ids.service';
import { PopularProductsService } from './popular-products.service';
import { PopularProductsResolver } from './popular-products.resolver';
import { shopApiExtensions } from './api/shop.schema';
import { POPULAR_PRODUCTS_OPTIONS, type PopularProductsOptions } from './types';

@VendurePlugin({
    imports: [PluginCommonModule, ReservationPlugin],
    shopApiExtensions: {
        schema: shopApiExtensions,
        resolvers: [PopularProductsResolver],
    },
    entities: [PopularRanking],
    providers: [
        PopularProductsService,
        PopularRankingService,
        HomeWidgetIdsService,
        StockScopedIdsService,
        {
            provide: POPULAR_PRODUCTS_OPTIONS,
            useFactory: (): PopularProductsOptions => PopularProductsPlugin.options,
        },
    ],
    compatibility: '>0.0.0',
})
export class PopularProductsPlugin {
    static options: PopularProductsOptions = {};

    static init(options: PopularProductsOptions): typeof PopularProductsPlugin {
        this.options = options;
        return this;
    }
}
