import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { ID } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission, PriceTypeAccessService } from '@mivend/plugin-access-control';

import { SpecialTermsPriceTypeService } from './special-terms-price-type.service';
import { DiscountGrantDraftService } from './discount-grant-draft.service';
import type { DiscountGrantRequestResult } from './discount-grant.types';
import type { DiscountGrantDraftInput } from './discount-grant.types';

@Resolver()
export class DiscountGrantDraftResolver {
    constructor(
        private drafts: DiscountGrantDraftService,
        private priceTypeAccess: PriceTypeAccessService,
        private termsPriceTypes: SpecialTermsPriceTypeService,
    ) {}

    @Query()
    @Allow(CustomPermission.RequestDiscountGrantApproval.Permission)
    async discountGrantScopeUuid(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID },
    ): Promise<string> {
        const allowed = await this.priceTypeAccess.allowedCodes(ctx);
        return this.drafts.scopeUuid(ctx, args.id, allowed);
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.RequestDiscountGrantApproval.Permission)
    async saveDiscountGrantDraft(
        @Ctx() ctx: RequestContext,
        @Args() args: { id?: ID | null; uuid?: string | null; input: DiscountGrantDraftInput },
    ): Promise<DiscountGrantRequestResult> {
        if (args.input.priceTypeCode) {
            await this.termsPriceTypes.assertAllowed(
                ctx,
                args.input.priceTypeCode,
                args.input.counterpartyIds ?? [],
            );
        }
        return this.drafts.save(ctx, args.input, args.id, args.uuid);
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.RequestDiscountGrantApproval.Permission)
    async submitDiscountGrantDraft(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID },
    ): Promise<DiscountGrantRequestResult> {
        return this.drafts.submit(ctx, args.id, (code, counterpartyIds) =>
            this.termsPriceTypes.assertAllowed(ctx, code, counterpartyIds),
        );
    }
}
