import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
    Allow,
    Ctx,
    Permission,
    RequestContext,
    Transaction,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';

import {
    RebateClientProgramReadService,
    type ClientRebateProgram,
} from './rebate-client-program-read.service';
import { clientPartnerUuid } from './rebate-client-partner';
import { guarded } from './rebate-program-guarded';
import { RebateProgramError, type RebateProgramErrorCode } from './rebate-program-error';
import { RebateProgramJoinService } from './rebate-program-join.service';
import type { ClientRebateOpenProgram } from './rebate-client-program-offer';
import {
    RebateProgramAcceptanceService,
    type RebateAcceptanceRow,
} from './rebate-program-acceptance.service';
import { RebateClientReadService, type ClientRebateProgress } from './rebate-client-read.service';

// Anything else would tell the client about rules or internal documents it must not see.
const CLIENT_CODES: RebateProgramErrorCode[] = [
    'NOT_FOUND',
    'PROGRAM_NOT_ACTIVE',
    'PROGRAM_ENDED',
    'REJOIN_TOO_EARLY',
    'FIRST_JOIN_BY_MANAGER',
    'REAPPLY_TOO_SOON',
];

function forClient(error: unknown): never {
    if (error instanceof RebateProgramError) {
        const code = error.code === 'OUT_OF_SCOPE' ? 'NOT_FOUND' : error.code;
        throw new UserInputError(`rebate.${CLIENT_CODES.includes(code) ? code : 'UNAVAILABLE'}`);
    }
    throw error;
}

@Resolver()
export class RebateShopResolver {
    constructor(
        private readonly reads: RebateClientReadService,
        private readonly programs: RebateClientProgramReadService,
        private readonly acceptances: RebateProgramAcceptanceService,
        private readonly connection: TransactionalConnection,
        private readonly joins: RebateProgramJoinService,
    ) {}

    // Any portal user of a counterparty of the partner acts for it, as with the acceptance of terms.
    @Transaction()
    @Mutation()
    @Allow(Permission.Owner)
    async applyForRebateProgram(
        @Ctx() ctx: RequestContext,
        @Args() args: { programUuid: string; comment?: string | null },
    ): Promise<boolean> {
        try {
            const partnerUuid = await clientPartnerUuid(this.connection, ctx);
            if (!partnerUuid) throw new RebateProgramError('NOT_FOUND');
            await this.joins.join(
                ctx,
                {
                    programUuid: args.programUuid,
                    partnerUuid,
                    goalAmount: null,
                    baseAmount: null,
                    comment: args.comment,
                },
                ctx.activeUserId ? Number(ctx.activeUserId) : null,
                'client',
            );
            return true;
        } catch (error) {
            return forClient(error);
        }
    }

    @Query()
    @Allow(Permission.Owner)
    rebateOpenProgramsForMe(@Ctx() ctx: RequestContext): Promise<ClientRebateOpenProgram[]> {
        return this.programs.open(ctx);
    }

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
