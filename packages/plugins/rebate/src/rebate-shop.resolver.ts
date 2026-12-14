import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, Permission, RequestContext } from '@vendure/core';

import {
    RebateClientProgramReadService,
    type ClientRebateProgram,
} from './rebate-client-program-read.service';
import { RebateClientReadService, type ClientRebateProgress } from './rebate-client-read.service';

@Resolver()
export class RebateShopResolver {
    constructor(
        private readonly reads: RebateClientReadService,
        private readonly programs: RebateClientProgramReadService,
    ) {}

    @Query()
    @Allow(Permission.Owner)
    rebateProgramsForMe(@Ctx() ctx: RequestContext): Promise<ClientRebateProgram[]> {
        return this.programs.list(ctx);
    }

    @Query()
    @Allow(Permission.Owner)
    rebateAgreementsForMe(@Ctx() ctx: RequestContext): Promise<Array<Record<string, unknown>>> {
        return this.reads.agreements(ctx);
    }

    @Query()
    @Allow(Permission.Owner)
    rebateProgressForMe(
        @Ctx() ctx: RequestContext,
        @Args() args: { agreementUuid: string },
    ): Promise<ClientRebateProgress | null> {
        return this.reads.progress(ctx, args.agreementUuid);
    }

    @Query()
    @Allow(Permission.Owner)
    rebateSettlementsForMe(
        @Ctx() ctx: RequestContext,
        @Args() args: { agreementUuid: string; take?: number },
    ): Promise<Array<Record<string, unknown>>> {
        return this.reads.settlements(ctx, args.agreementUuid, args.take);
    }
}
