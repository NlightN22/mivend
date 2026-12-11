import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { CommitmentDecisionService, type RecordedDecision } from './commitment-decision.service';

@Resolver()
export class CommitmentDecisionResolver {
    constructor(private readonly decisions: CommitmentDecisionService) {}

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageContracts.Permission)
    decideCommitment(
        @Ctx() ctx: RequestContext,
        @Args() args: { commitmentId: string; resolution: string; reason?: string | null },
    ): Promise<RecordedDecision> {
        return this.decisions.decide(ctx, args.commitmentId, args.resolution, args.reason);
    }
}
