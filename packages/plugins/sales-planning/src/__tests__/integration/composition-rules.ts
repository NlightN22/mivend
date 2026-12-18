import type { TransactionalConnection } from '@vendure/core';
import {
    ProductRuleRowsService,
    ProductScopeReadService,
    ScopePinService,
} from '@mivend/plugin-territories';
import type { ProductRangeService } from '@mivend/plugin-territories/dist/src/product/product-range.service';
import { ProductRulesService } from '@mivend/plugin-territories/dist/src/product/product-rules.service';
import type { ProductSliceService } from '@mivend/plugin-territories/dist/src/product/product-slice.service';

type Args = ConstructorParameters<typeof ProductRulesService>;

// The territory rule writer with the real scope pin services over the test connection.
export function productRules(
    connection: TransactionalConnection,
    parts: {
        scopes: Args[1];
        read: Args[2];
        ranges: ProductRangeService;
        slices: ProductSliceService;
        dates: Args[6];
    },
): ProductRulesService {
    return new ProductRulesService(
        connection,
        parts.scopes,
        parts.read,
        parts.ranges,
        parts.slices,
        {} as never,
        parts.dates,
        new ScopePinService(connection),
        new ProductRuleRowsService(new ProductScopeReadService(connection)),
    );
}
