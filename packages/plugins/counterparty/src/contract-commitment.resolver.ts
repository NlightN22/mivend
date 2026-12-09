import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { ContractCommitmentReadService } from './contract-commitment-read.service';
import type { CommitmentView, CounterpartyCommitments } from './contract-commitment-read.service';
import {
    ContractCommitmentService,
    type CommitmentCreateInput,
    type CommitmentUpdateInput,
} from './contract-commitment.service';

@Resolver()
export class ContractCommitmentResolver {
    constructor(
        private readonly commitments: ContractCommitmentService,
        private readonly reads: ContractCommitmentReadService,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadCounterparty.Permission)
    contractCommitments(
        @Ctx() ctx: RequestContext,
        @Args() args: { contractId: string },
    ): Promise<CommitmentView[]> {
        return this.reads.forContract(ctx, args.contractId);
    }

    @Query()
    @Allow(CustomPermission.ReadCounterparty.Permission)
    counterpartyCommitments(
        @Ctx() ctx: RequestContext,
        @Args() args: { counterpartyId: string },
    ): Promise<CounterpartyCommitments> {
        return this.reads.forCounterparty(ctx, args.counterpartyId);
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageContracts.Permission)
    async createContractCommitment(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: CommitmentCreateInput },
    ): Promise<CommitmentView> {
        const created = await this.commitments.create(ctx, args.input);
        return this.reads.describe(ctx, created);
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageContracts.Permission)
    async updateContractCommitment(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: CommitmentUpdateInput },
    ): Promise<CommitmentView> {
        const updated = await this.commitments.update(ctx, args.input);
        return this.reads.describe(ctx, updated);
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageContracts.Permission)
    async deactivateContractCommitment(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: string; reason?: string | null },
    ): Promise<CommitmentView> {
        const updated = await this.commitments.update(ctx, {
            id: args.id,
            isActive: false,
            reason: args.reason,
        });
        return this.reads.describe(ctx, updated);
    }
}
