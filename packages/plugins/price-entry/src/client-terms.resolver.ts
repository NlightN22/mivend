import { Args, Query, Resolver } from '@nestjs/graphql';
import { ID } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, Permission, RequestContext } from '@vendure/core';

import type { AppliedBenefit, CartBenefits } from './applied-benefits';
import { CartBenefitsService } from './cart-benefits.service';
import { ClientTermsReadService, type CustomerTermRow } from './client-terms-read.service';
import { LookupMemo } from './lookup-memo';
import type { PriceExplanation } from './price-explanation';
import { PriceExplanationService } from './price-explanation.service';
import { PriceResolutionService } from './price-resolution.service';

@Resolver()
export class ClientTermsResolver {
    constructor(
        private readonly terms: ClientTermsReadService,
        private readonly explanations: PriceExplanationService,
        private readonly prices: PriceResolutionService,
        private readonly benefits: CartBenefitsService,
    ) {}

    @Query()
    @Allow(Permission.Owner)
    async myCommercialTerms(
        @Ctx() ctx: RequestContext,
        @Args()
        args: { options?: { take?: number | null; skip?: number | null; kind?: string | null } },
    ): Promise<{ items: CustomerTermRow[]; totalItems: number }> {
        const scope = await this.prices.catalogPricingScope(ctx, new LookupMemo());
        return this.terms.list(ctx, args.options ?? {}, scope.userCode ?? scope.defaultCode);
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

    @Query()
    @Allow(Permission.Owner)
    cartBenefits(@Ctx() ctx: RequestContext): Promise<CartBenefits> {
        return this.benefits.forActiveOrder(ctx);
    }

    @Query()
    @Allow(Permission.Owner)
    orderBenefits(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<AppliedBenefit[]> {
        return this.benefits.forOrder(ctx, args.orderId);
    }
}
