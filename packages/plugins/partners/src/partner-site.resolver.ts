import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, Transaction, UserInputError } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { PartnerSiteLinkService } from './partner-site-link.service';
import { PartnerSiteReadService } from './partner-site-read.service';
import { PartnerSiteRegistryService } from './partner-site-registry.service';
import type { PartnerSiteDto, SiteListOptions, SiteRegistryItemDto } from './types';

const READ = CustomPermission.ReadPartners.Permission;
const EDIT = CustomPermission.EditPartners.Permission;

type SiteList = { items: PartnerSiteDto[]; totalItems: number };

function entityId(value: ID): number {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) throw new UserInputError('Invalid id');
    return id;
}

@Resolver()
export class PartnerSiteResolver {
    constructor(
        private readonly read: PartnerSiteReadService,
        private readonly links: PartnerSiteLinkService,
        private readonly registry: PartnerSiteRegistryService,
    ) {}

    @Query()
    @Allow(READ)
    partnerSites(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID; take?: number; skip?: number },
    ): Promise<SiteList> {
        return this.read.sitesOfPartner(ctx, entityId(args.partnerId), args);
    }

    @Query()
    @Allow(READ)
    siteList(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: SiteListOptions },
    ): Promise<{ items: SiteRegistryItemDto[]; totalItems: number }> {
        return this.registry.list(ctx, args.options);
    }

    @Query()
    @Allow(READ)
    siteDefects(
        @Ctx() ctx: RequestContext,
        @Args() args: { take?: number; skip?: number },
    ): Promise<SiteList> {
        return this.read.defects(ctx, args);
    }

    @Query()
    @Allow(EDIT)
    counterpartySites(
        @Ctx() ctx: RequestContext,
        @Args() args: { counterpartyId: ID },
    ): Promise<PartnerSiteDto[]> {
        return this.read.ofCounterparty(ctx, entityId(args.counterpartyId));
    }

    @Query()
    @Allow(READ)
    siteSearch(
        @Ctx() ctx: RequestContext,
        @Args() args: { term: string; excludePartnerId?: ID | null },
    ): Promise<PartnerSiteDto[]> {
        const exclude = args.excludePartnerId == null ? null : entityId(args.excludePartnerId);
        return this.read.search(ctx, args.term, exclude);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async linkPartnerSite(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID; siteId: ID },
    ): Promise<SiteList> {
        const partnerId = entityId(args.partnerId);
        await this.links.link(ctx, partnerId, entityId(args.siteId));
        return this.read.sitesOfPartner(ctx, partnerId, { take: 200 });
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async unlinkPartnerSite(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID; siteId: ID },
    ): Promise<SiteList> {
        const partnerId = entityId(args.partnerId);
        await this.links.unlink(ctx, partnerId, entityId(args.siteId));
        return this.read.sitesOfPartner(ctx, partnerId, { take: 200 });
    }
}
