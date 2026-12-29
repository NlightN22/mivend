import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { ID } from '@vendure/common/lib/shared-types';
import {
    Allow,
    Ctx,
    PaginatedList,
    Permission,
    RequestContext,
    Transaction,
    ForbiddenError,
} from '@vendure/core';
import {
    AccessScopeService,
    CustomPermission,
    PriceTypeAccessService,
    seesClientNames,
} from '@mivend/plugin-access-control';

import { DiscountRegistryEntry } from './discount-registry-entry.entity';
import { DiscountRegistryListOptions, DiscountRegistryService } from './discount-registry.service';
import { PartnerCounterpartyScopeService } from './partner-counterparty-scope.service';
import { DiscountGrantStopService } from './discount-grant-stop.service';
import { narrowByOwnership, narrowToSpecialTerms } from './registry-ownership';

const usesPartnerName = (filter: object | null | undefined): boolean =>
    !!filter &&
    Object.entries(filter).some(([key, value]) =>
        key === '_and' || key === '_or'
            ? (value as object[]).some(usesPartnerName)
            : key === 'partnerName' && value != null,
    );

@Resolver()
export class DiscountRegistryResolver {
    constructor(
        private discountRegistryService: DiscountRegistryService,
        private priceTypeAccess: PriceTypeAccessService,
        private accessScope: AccessScopeService,
        private partnerScope: PartnerCounterpartyScopeService,
        private grantStop: DiscountGrantStopService,
    ) {}

    private async viewerId(ctx: RequestContext): Promise<string | null> {
        return (await this.accessScope.getActorAdministrator(ctx))?.id ?? null;
    }

    @Query()
    @Allow(Permission.ReadCatalog)
    async discountRegistryPage(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: DiscountRegistryListOptions },
    ): Promise<PaginatedList<DiscountRegistryEntry>> {
        const { priceTypeCode, ownership, excludeMarketing, ...rest } = args.options ?? {};
        const hideClientNames = !seesClientNames(ctx);
        // Matching or ordering by a name would tell it just as well.
        if (hideClientNames && (rest.sort?.partnerName || usesPartnerName(rest.filter))) {
            throw new ForbiddenError();
        }
        if (priceTypeCode) await this.priceTypeAccess.assertCodeAllowed(ctx, priceTypeCode);
        return this.discountRegistryService.findAllPaginated(ctx, {
            ...rest,
            priceTypeCode,
            hideClientNames,
            allowedPriceTypeCodes: await this.priceTypeAccess.allowedCodes(ctx),
            viewerAdministratorId: await this.viewerId(ctx),
            narrow: async qb => {
                await this.partnerScope.narrow(ctx, qb, rest.filter, 'any');
                await narrowByOwnership(this.accessScope, ctx, qb, ownership);
                if (excludeMarketing) narrowToSpecialTerms(qb);
            },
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
            await this.viewerId(ctx),
        );
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.RequestDiscountGrantApproval.Permission)
    async publishSpecialTerms(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID; published: boolean },
    ): Promise<DiscountRegistryEntry> {
        return this.discountRegistryService.setPublished(
            ctx,
            args.id,
            args.published,
            await this.priceTypeAccess.allowedCodes(ctx),
        );
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.RequestDiscountGrantApproval.Permission)
    async stopSpecialTerms(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID; reason: string },
    ): Promise<DiscountRegistryEntry> {
        return this.grantStop.stop(
            ctx,
            args.id,
            args.reason,
            await this.priceTypeAccess.allowedCodes(ctx),
        );
    }
}
