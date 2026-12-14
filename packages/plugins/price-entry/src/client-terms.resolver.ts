import { Args, Query, Resolver } from '@nestjs/graphql';
import { ID } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, Permission, RequestContext } from '@vendure/core';

import { ClientTermsReadService, type CustomerTermRow } from './client-terms-read.service';
import type { PriceExplanation } from './price-explanation';
import { PriceExplanationService } from './price-explanation.service';

@Resolver()
export class ClientTermsResolver {
    constructor(
        private readonly terms: ClientTermsReadService,
        private readonly explanations: PriceExplanationService,
    ) {}

    @Query()
    @Allow(Permission.Owner)
    myCommercialTerms(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: { take?: number | null; skip?: number | null } },
    ): Promise<{ items: CustomerTermRow[]; totalItems: number }> {
        return this.terms.list(ctx, args.options ?? {});
    }

    @Query()
    @Allow(Permission.Owner)
    priceExplanation(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderLineId: ID },
    ): Promise<PriceExplanation | null> {
        return this.explanations.forOrderLine(ctx, args.orderLineId);
    }

    @Query()
    @Allow(Permission.Owner)
    priceExplanationForVariant(
        @Ctx() ctx: RequestContext,
        @Args() args: { variantId: ID },
    ): Promise<PriceExplanation | null> {
        return this.explanations.forVariant(ctx, args.variantId);
    }
}
