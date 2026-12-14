import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { entityId } from '../entity-id';
import { PartnerReadService } from '../partner-read.service';
import { PartnerOwnerService } from './partner-owner.service';
import { PartnerOwnerReadService } from './partner-owner-read.service';
import type { PartnerOwnerDto } from './owner-types';

const READ = CustomPermission.ReadPartners.Permission;
const EDIT = CustomPermission.EditPartners.Permission;

@Resolver()
export class PartnerOwnerResolver {
    constructor(
        private readonly partners: PartnerReadService,
        private readonly reader: PartnerOwnerReadService,
        private readonly writer: PartnerOwnerService,
    ) {}

    @Query()
    @Allow(READ)
    async partnerOwner(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID },
    ): Promise<PartnerOwnerDto | null> {
        const partner = await this.partners.get(ctx, entityId(args.partnerId));
        // Owner history and territory are withheld from a linked caller.
        return partner && !partner.limitedView ? this.reader.detail(ctx, partner.id) : null;
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async setPartnerOwner(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID; administratorId: ID; validFrom?: string | null },
    ): Promise<PartnerOwnerDto | null> {
        const id = entityId(args.partnerId);
        await this.writer.change(ctx, id, String(args.administratorId), args.validFrom);
        return this.reader.detail(ctx, id);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async clearPartnerOwner(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID; validFrom?: string | null },
    ): Promise<PartnerOwnerDto | null> {
        const id = entityId(args.partnerId);
        await this.writer.change(ctx, id, null, args.validFrom);
        return this.reader.detail(ctx, id);
    }
}
