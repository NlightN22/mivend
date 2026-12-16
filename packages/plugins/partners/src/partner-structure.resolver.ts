import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, Transaction, UserInputError } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import {
    PartnerCreditBackfillService,
    type CreditBackfillResult,
} from './partner-credit-backfill.service';
import {
    PartnerCreditRecomputeService,
    type CreditRecomputeResult,
} from './partner-credit-recompute.service';
import {
    PartnerInactiveLinksSweepService,
    type InactiveLinksSweepResult,
} from './partner-inactive-links-sweep.service';
import {
    PartnerEmptySweepService,
    type EmptyPartnersSweepResult,
} from './empty/partner-empty-sweep.service';
import { PartnerReadService } from './partner-read.service';
import { PartnerStructureLogService } from './partner-structure-log.service';
import { PartnerStructureService } from './partner-structure.service';
import type { PartnerDto, PartnerStructureLogDto } from './types';

const MANAGE = CustomPermission.ManagePartnerStructure.Permission;

function entityId(value: ID): number {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) throw new UserInputError('Invalid id');
    return id;
}

@Resolver()
export class PartnerStructureResolver {
    constructor(
        private readonly structure: PartnerStructureService,
        private readonly log: PartnerStructureLogService,
        private readonly read: PartnerReadService,
        private readonly creditBackfill: PartnerCreditBackfillService,
        private readonly creditRecompute: PartnerCreditRecomputeService,
        private readonly inactiveLinks: PartnerInactiveLinksSweepService,
        private readonly emptyPartners: PartnerEmptySweepService,
    ) {}

    @Query()
    @Allow(MANAGE)
    async partnerStructureLog(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID; take?: number; skip?: number },
    ): Promise<{ items: PartnerStructureLogDto[]; totalItems: number }> {
        const partnerId = entityId(args.partnerId);
        const partner = await this.read.get(ctx, partnerId);
        // The log names counterparties moved in and out, so a linked caller gets none of it.
        if (!partner || partner.limitedView) return { items: [], totalItems: 0 };
        return this.log.list(ctx, partnerId, args);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    async movePartnerCounterparty(
        @Ctx() ctx: RequestContext,
        @Args() args: { counterpartyId: ID; toPartnerId: ID; reason: string },
    ): Promise<PartnerDto | null> {
        const target = entityId(args.toPartnerId);
        await this.structure.moveCounterparty(
            ctx,
            entityId(args.counterpartyId),
            target,
            args.reason,
        );
        return this.read.get(ctx, target);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    async splitPartner(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID; counterpartyIds: ID[]; newName: string; reason: string },
    ): Promise<PartnerDto | null> {
        const created = await this.structure.splitPartner(
            ctx,
            entityId(args.partnerId),
            args.counterpartyIds.map(entityId),
            args.newName,
            args.reason,
        );
        return this.read.get(ctx, Number(created.id));
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    async mergePartners(
        @Ctx() ctx: RequestContext,
        @Args() args: { sourcePartnerId: ID; targetPartnerId: ID; reason: string },
    ): Promise<PartnerDto | null> {
        const target = entityId(args.targetPartnerId);
        await this.structure.mergePartners(
            ctx,
            entityId(args.sourcePartnerId),
            target,
            args.reason,
        );
        return this.read.get(ctx, target);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    async resolvePartnerReview(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID; reason: string },
    ): Promise<PartnerDto | null> {
        const partnerId = entityId(args.partnerId);
        await this.structure.resolveReview(ctx, partnerId, args.reason);
        return this.read.get(ctx, partnerId);
    }

    // No @Transaction: each batch commits on its own so an interrupted run keeps what it wrote.
    @Mutation()
    @Allow(MANAGE)
    initPartnerCredit(
        @Ctx() ctx: RequestContext,
        @Args() args: { dryRun: boolean },
    ): Promise<CreditBackfillResult> {
        return this.creditBackfill.run(ctx, args.dryRun);
    }

    // No @Transaction, as above: batches commit one by one.
    @Mutation()
    @Allow(MANAGE)
    recomputePartnerCredit(
        @Ctx() ctx: RequestContext,
        @Args() args: { dryRun: boolean; afterPartnerId?: ID | null },
    ): Promise<CreditRecomputeResult> {
        return this.creditRecompute.run(ctx, {
            dryRun: args.dryRun,
            afterPartnerId: args.afterPartnerId ? entityId(args.afterPartnerId) : undefined,
        });
    }

    // No @Transaction, as above: each closure commits on its own.
    @Mutation()
    @Allow(MANAGE)
    closeInactiveCounterpartyLinks(
        @Ctx() ctx: RequestContext,
        @Args() args: { dryRun: boolean; afterCounterpartyId?: ID | null },
    ): Promise<InactiveLinksSweepResult> {
        return this.inactiveLinks.run(ctx, {
            dryRun: args.dryRun,
            afterCounterpartyId: args.afterCounterpartyId
                ? entityId(args.afterCounterpartyId)
                : undefined,
        });
    }

    // No @Transaction: each partner is decided on its own transaction.
    @Mutation()
    @Allow(MANAGE)
    sweepEmptyPartners(
        @Ctx() ctx: RequestContext,
        @Args() args: { dryRun: boolean; afterPartnerId?: ID | null },
    ): Promise<EmptyPartnersSweepResult> {
        return this.emptyPartners.run(ctx, {
            dryRun: args.dryRun,
            afterPartnerId: args.afterPartnerId ? entityId(args.afterPartnerId) : undefined,
        });
    }
}
