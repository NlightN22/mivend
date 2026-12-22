import { Args, Query, Mutation, Resolver } from '@nestjs/graphql';
import { ID } from '@vendure/common/lib/shared-types';
import {
    Allow,
    ConfigService,
    Ctx,
    PaginatedList,
    Permission,
    RequestContext,
    Transaction,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { CustomPermission, PriceTypeAccessService } from '@mivend/plugin-access-control';

import { loadDiscountFacetOptions, type DiscountFacetOption } from './discount-facet-options';
import { activeGrantCounts } from './discount-grant-counts';
import { DiscountGrantService } from './discount-grant.service';
import {
    SpecialTermsPriceTypeService,
    type SpecialTermsPriceType,
} from './special-terms-price-type.service';
import type { DiscountGrantRequestResult } from './discount-grant.types';
import {
    DiscountGrantInput,
    DiscountGrantForCustomer,
    DiscountGrantsForCounterpartyOptions,
} from './discount-grant.types';
import { DiscountGrant } from './discount-grant.entity';

const MAX_COUNT_IDS = 200;

@Resolver()
export class DiscountGrantResolver {
    constructor(
        private discountGrantService: DiscountGrantService,
        private priceTypeAccess: PriceTypeAccessService,
        private termsPriceTypes: SpecialTermsPriceTypeService,
        private connection: TransactionalConnection,
        private configService: ConfigService,
    ) {}

    @Query()
    @Allow(CustomPermission.RequestDiscountGrantApproval.Permission)
    specialTermsPriceType(
        @Ctx() ctx: RequestContext,
        @Args() args: { counterpartyId: ID },
    ): Promise<SpecialTermsPriceType | null> {
        return this.termsPriceTypes.forCounterparty(ctx, String(args.counterpartyId));
    }

    @Query()
    @Allow(Permission.ReadCatalog)
    discountFacetOptions(@Ctx() ctx: RequestContext): Promise<DiscountFacetOption[]> {
        return loadDiscountFacetOptions(
            this.connection,
            ctx,
            this.configService.defaultLanguageCode,
        );
    }

    @Query()
    @Allow(Permission.ReadCatalog)
    async expiringDiscountGrants(
        @Ctx() ctx: RequestContext,
        @Args() args: { withinDays: number },
    ): Promise<{ items: DiscountGrant[]; totalItems: number }> {
        return this.discountGrantService.findExpiringSoon(
            ctx,
            args.withinDays,
            await this.priceTypeAccess.allowedCodes(ctx),
        );
    }

    @Query()
    @Allow(Permission.ReadCatalog)
    async discountGrantsForCounterparty(
        @Ctx() ctx: RequestContext,
        @Args() args: { counterpartyId: ID; options?: DiscountGrantsForCounterpartyOptions },
    ): Promise<PaginatedList<DiscountGrantForCustomer>> {
        return this.discountGrantService.findForCounterparty(ctx, args.counterpartyId, {
            ...args.options,
            allowedPriceTypeCodes: await this.priceTypeAccess.allowedCodes(ctx),
        });
    }

    @Query()
    @Allow(Permission.ReadCatalog)
    async activeDiscountCounts(
        @Ctx() ctx: RequestContext,
        @Args() args: { counterpartyIds: ID[] },
    ): Promise<Array<{ counterpartyId: string; count: number }>> {
        if (args.counterpartyIds.length > MAX_COUNT_IDS) {
            throw new UserInputError(`At most ${MAX_COUNT_IDS} counterparties per request`);
        }
        const counts = await activeGrantCounts(
            this.connection,
            ctx,
            args.counterpartyIds.map(String),
            await this.priceTypeAccess.allowedCodes(ctx),
        );
        return [...counts].map(([counterpartyId, count]) => ({ counterpartyId, count }));
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.RequestDiscountGrantApproval.Permission)
    async requestDiscountGrant(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: DiscountGrantInput },
    ): Promise<DiscountGrantRequestResult> {
        await this.termsPriceTypes.assertAllowed(
            ctx,
            args.input.priceTypeCode,
            args.input.counterpartyIds ?? [],
        );
        return this.discountGrantService.requestGrant(ctx, args.input);
    }
}
