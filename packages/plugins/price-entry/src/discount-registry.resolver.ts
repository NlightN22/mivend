import { Args, Query, Resolver } from '@nestjs/graphql';
import type { ID } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, PaginatedList, Permission, RequestContext } from '@vendure/core';
import { PriceTypeAccessService } from '@mivend/plugin-access-control';

import { DiscountRegistryEntry } from './discount-registry-entry.entity';
import { DiscountRegistryListOptions, DiscountRegistryService } from './discount-registry.service';

@Resolver()
export class DiscountRegistryResolver {
    constructor(
        private discountRegistryService: DiscountRegistryService,
        private priceTypeAccess: PriceTypeAccessService,
    ) {}

    @Query()
    @Allow(Permission.ReadCatalog)
    async discountRegistryPage(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: DiscountRegistryListOptions },
    ): Promise<PaginatedList<DiscountRegistryEntry>> {
        const { priceTypeCode, ...rest } = args.options ?? {};
        if (priceTypeCode) await this.priceTypeAccess.assertCodeAllowed(ctx, priceTypeCode);
        return this.discountRegistryService.findAllPaginated(ctx, {
            ...rest,
            priceTypeCode,
            allowedPriceTypeCodes: await this.priceTypeAccess.allowedCodes(ctx),
        });
    }

    @Query()
    @Allow(Permission.ReadCatalog)
    async discountRegistryEntry(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID },
    ): Promise<DiscountRegistryEntry | null> {
        return this.discountRegistryService.findVisibleById(
            ctx,
            args.id,
            await this.priceTypeAccess.allowedCodes(ctx),
        );
    }
}
