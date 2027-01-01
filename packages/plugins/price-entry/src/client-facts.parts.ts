import { OrderLineDiscountResolver, ProductVariantPriceResolver } from './price-entry.resolver';
import { clientTermsSchema } from './client-terms.schema';
import { ClientTermsResolver } from './client-terms.resolver';
import { ClientTermsReadService } from './client-terms-read.service';
import { GrantedDiscountReadService } from './granted-discount-read.service';
import { GrantedDiscountShopResolver } from './granted-discount.resolver';
import { grantedDiscountSchema } from './granted-discount.schema';

export const CLIENT_FACTS_SHOP_PARTS = {
    schemas: [clientTermsSchema, grantedDiscountSchema],
    resolvers: [
        ProductVariantPriceResolver,
        OrderLineDiscountResolver,
        ClientTermsResolver,
        GrantedDiscountShopResolver,
    ],
    providers: [ClientTermsReadService, GrantedDiscountReadService],
};
