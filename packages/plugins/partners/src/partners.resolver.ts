import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { entityId } from './entity-id';
import { PartnerCandidateService } from './partner-candidate.service';
import { PartnerLinkService } from './partner-link.service';
import {
    PartnerPopulationPreviewService,
    type PopulationPreview,
} from './partner-population-preview.service';
import { PartnerReadService } from './partner-read.service';
import { PartnerTaxIdOverlapService } from './partner-tax-id-overlap.service';
import { PartnerWriteService } from './partner-write.service';
import type {
    PartnerCandidateDto,
    PartnerCounterpartyDto,
    PartnerDto,
    PartnerCreateInput,
    PartnerInput,
    PartnerListOptions,
    PartnerTaxIdOverlapDto,
} from './types';

import { PartnerPriceTypeService } from './partner-price-type.service';

const READ = CustomPermission.ReadPartners.Permission;
const EDIT = CustomPermission.EditPartners.Permission;
const CREATE = CustomPermission.CreatePartner.Permission;

@Resolver()
export class PartnersResolver {
    constructor(
        private readonly read: PartnerReadService,
        private readonly write: PartnerWriteService,
        private readonly links: PartnerLinkService,
        private readonly population: PartnerPopulationPreviewService,
        private readonly overlaps: PartnerTaxIdOverlapService,
        private readonly candidates: PartnerCandidateService,
        private readonly priceType: PartnerPriceTypeService,
    ) {}

    @Query()
    @Allow(READ)
    partners(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: PartnerListOptions },
    ): Promise<{ items: PartnerDto[]; totalItems: number }> {
        return this.read.list(ctx, args.options);
    }

    @Query()
    @Allow(EDIT, CREATE)
    partnerCandidates(
        @Ctx() ctx: RequestContext,
        @Args() args: { search?: string | null; counterpartyId?: ID | null },
    ): Promise<PartnerCandidateDto[]> {
        return this.candidates.search(ctx, {
            search: args.search,
            counterpartyId: args.counterpartyId == null ? null : entityId(args.counterpartyId),
        });
    }

    @Query()
    @Allow(READ)
    partner(@Ctx() ctx: RequestContext, @Args() args: { id: ID }): Promise<PartnerDto | null> {
        return this.read.get(ctx, entityId(args.id));
    }

    @Query()
    @Allow(READ)
    partnerTaxIdOverlaps(
        @Ctx() ctx: RequestContext,
        @Args() args: { take?: number; skip?: number },
    ): Promise<{ items: PartnerTaxIdOverlapDto[]; totalItems: number }> {
        return this.overlaps.list(ctx, args);
    }

    @Query()
    @Allow(EDIT)
    partnerResponsibleCandidates(
        @Ctx() ctx: RequestContext,
    ): Promise<Array<{ id: string; name: string }>> {
        return this.read.candidates(ctx);
    }

    @Query()
    @Allow(EDIT)
    partnerPopulationPreview(
        @Ctx() ctx: RequestContext,
        @Args() args: { groupErpId: string; sizeLimit?: number; take?: number; skip?: number },
    ): Promise<PopulationPreview> {
        return this.population.preview(ctx, args);
    }

    @Query()
    @Allow(READ)
    partnerCounterparties(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            partnerId: ID;
            take?: number;
            skip?: number;
            search?: string;
            activeOnly?: boolean;
        },
    ): Promise<{ items: PartnerCounterpartyDto[]; totalItems: number; contractCount: number }> {
        return this.read.counterparties(ctx, entityId(args.partnerId), args);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT, CREATE)
    async createPartner(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: PartnerCreateInput },
    ): Promise<PartnerDto | null> {
        const created = await this.write.createManual(ctx, args.input);
        return this.read.getCreated(ctx, Number(created.id));
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async updatePartner(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID; input: PartnerInput },
    ): Promise<PartnerDto | null> {
        const updated = await this.write.update(ctx, entityId(args.id), args.input);
        return this.read.get(ctx, Number(updated.id));
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async setPartnerPriceType(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID; priceTypeId?: ID | null; reason: string },
    ): Promise<PartnerDto | null> {
        const partnerId = entityId(args.partnerId);
        const priceTypeId = args.priceTypeId == null ? null : String(args.priceTypeId);
        await this.priceType.set(ctx, partnerId, priceTypeId, args.reason);
        return this.read.get(ctx, partnerId);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async linkPartnerCounterparty(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID; counterpartyId: ID },
    ): Promise<PartnerDto | null> {
        const partnerId = entityId(args.partnerId);
        await this.links.link(ctx, partnerId, entityId(args.counterpartyId));
        return this.read.get(ctx, partnerId);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async unlinkPartnerCounterparty(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID; counterpartyId: ID },
    ): Promise<PartnerDto | null> {
        const partnerId = entityId(args.partnerId);
        await this.links.unlink(ctx, partnerId, entityId(args.counterpartyId));
        return this.read.get(ctx, partnerId);
    }
}
