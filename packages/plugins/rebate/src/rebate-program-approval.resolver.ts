import { Args, Mutation, Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import {
    RebateProgramApprovalPort,
    type RebateProgramApprovalAttempt,
} from './rebate-program-approval.port';
import { RebateProgramApprovalService } from './rebate-program-approval.service';
import { RebateProgramReadService } from './rebate-program-read.service';
import { guarded } from './rebate-program-guarded';

@Resolver('RebateProgram')
export class RebateProgramApprovalResolver {
    constructor(
        private readonly approvals: RebateProgramApprovalService,
        private readonly port: RebateProgramApprovalPort,
        private readonly reads: RebateProgramReadService,
    ) {}

    @ResolveField()
    approval(
        @Ctx() ctx: RequestContext,
        @Parent() program: { uuid: string },
    ): Promise<RebateProgramApprovalAttempt | null> {
        return this.port.lastAttempt(ctx, program.uuid);
    }

    @ResolveField()
    participantCount(
        @Ctx() ctx: RequestContext,
        @Parent() program: { uuid: string },
    ): Promise<number> {
        return this.reads.participantCount(ctx, program.uuid);
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageRebateProgram.Permission)
    submitRebateProgram(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<Record<string, unknown> | null> {
        return guarded(async () => {
            await this.approvals.submit(ctx, args.uuid);
            return this.reads.program(ctx, args.uuid);
        });
    }
}
