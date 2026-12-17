import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
    Allow,
    Ctx,
    Permission,
    RequestContext,
    Transaction,
    TransactionalConnection,
} from '@vendure/core';

import {
    RebateClientProgramReadService,
    type ClientRebateProgram,
} from './rebate-client-program-read.service';
import { clientPartnerUuid } from './rebate-client-partner';
import { guarded } from './rebate-program-guarded';
import { RebateProgramError } from './rebate-program-error';
import {
    RebateProgramAcceptanceService,
    type RebateAcceptanceRow,
} from './rebate-program-acceptance.service';
import { RebateClientReadService, type ClientRebateProgress } from './rebate-client-read.service';

@Resolver()
export class RebateShopResolver {
    constructor(
        private readonly reads: RebateClientReadService,
        private readonly programs: RebateClientProgramReadService,
        private readonly acceptances: RebateProgramAcceptanceService,
        private readonly connection: TransactionalConnection,
    ) {}

    @Transaction()
    @Mutation()
    @Allow(Permission.Owner)
    acceptRebateProgramTerms(
        @Ctx() ctx: RequestContext,
        @Args() args: { programUuid: string; termsVersion: number },
    ): Promise<RebateAcceptanceRow> {
        return guarded(async () => {
            const partner = await clientPartnerUuid(this.connection, ctx);
            if (!partner) throw new RebateProgramError('NOT_FOUND');
            return this.acceptances.accept(ctx, args.programUuid, partner, args.termsVersion, {
                channel: 'client',
                userId: ctx.activeUserId ? Number(ctx.activeUserId) : null,
                note: null,
            });
        });
    }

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
