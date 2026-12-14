import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { entityId } from '../entity-id';
import type { PartnerCommitment } from '../entities/partner-commitment.entity';
import { PartnerCommitmentReadService } from './partner-commitment-read.service';
import { PartnerCommitmentService } from './partner-commitment.service';
import type { PartnerCommitmentTree } from './partner-commitment-view';
import type {
    DistributionInput,
    PartnerCommitmentCreateInput,
    PartnerCommitmentUpdateInput,
} from './partner-commitment.types';

interface StatusArgs {
    id: string;
    expectedVersion: number;
    reason?: string | null;
}

// ReadPartners alone does not show counterparties, so every operation also needs ReadCounterparty.
function assertReadsCounterparties(ctx: RequestContext): void {
    if (!ctx.userHasPermissions([CustomPermission.ReadCounterparty.Permission]))
        throw new ForbiddenError();
}

@Resolver()
export class PartnerCommitmentResolver {
    constructor(
        private readonly commitments: PartnerCommitmentService,
        private readonly reads: PartnerCommitmentReadService,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadPartners.Permission)
    partnerCommitments(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: string },
    ): Promise<PartnerCommitment[]> {
        assertReadsCounterparties(ctx);
        return this.reads.list(ctx, entityId(args.partnerId));
    }

    @Query()
    @Allow(CustomPermission.ReadPartners.Permission)
    partnerCommitment(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: string },
    ): Promise<PartnerCommitmentTree | null> {
        assertReadsCounterparties(ctx);
        return this.reads.get(ctx, entityId(args.id));
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageContracts.Permission)
    createPartnerCommitment(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: PartnerCommitmentCreateInput },
    ): Promise<PartnerCommitment> {
        assertReadsCounterparties(ctx);
        return this.commitments.create(ctx, args.input);
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageContracts.Permission)
    updatePartnerCommitment(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: PartnerCommitmentUpdateInput },
    ): Promise<PartnerCommitment> {
        assertReadsCounterparties(ctx);
        return this.commitments.update(ctx, args.input);
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageContracts.Permission)
    savePartnerCommitmentDistribution(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: DistributionInput },
    ): Promise<PartnerCommitment> {
        assertReadsCounterparties(ctx);
        return this.commitments.saveDistribution(ctx, args.input);
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageContracts.Permission)
    activatePartnerCommitment(
        @Ctx() ctx: RequestContext,
        @Args() args: StatusArgs,
    ): Promise<PartnerCommitment> {
        assertReadsCounterparties(ctx);
        return this.commitments.activate(ctx, args.id, args.expectedVersion, args.reason);
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageContracts.Permission)
    cancelPartnerCommitment(
        @Ctx() ctx: RequestContext,
        @Args() args: StatusArgs,
    ): Promise<PartnerCommitment> {
        assertReadsCounterparties(ctx);
        return this.commitments.cancel(ctx, args.id, args.expectedVersion, args.reason);
    }
}
