import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { clampTake } from 'shared';

import { assertSeesPartners } from './rebate-identity';
import { guarded } from './rebate-program-guarded';
import {
    RebateProgramAcceptanceService,
    type RebateAcceptanceRow,
} from './rebate-program-acceptance.service';
import { RebateVisibilityService } from './rebate-visibility.service';

const READ = CustomPermission.ReadRebate.Permission;
const RECORD = CustomPermission.RecordRebateAcceptance.Permission;

@Resolver()
export class RebateProgramAcceptanceResolver {
    constructor(
        private readonly acceptances: RebateProgramAcceptanceService,
        private readonly visibility: RebateVisibilityService,
    ) {}

    @Query()
    @Allow(READ)
    async rebateProgramAcceptances(
        @Ctx() ctx: RequestContext,
        @Args() args: { programUuid: string; partnerUuid?: string | null; take?: number },
    ): Promise<RebateAcceptanceRow[]> {
        assertSeesPartners(ctx);
        if (args.partnerUuid) await this.visibility.assertPartner(ctx, args.partnerUuid);
        const owners = await this.visibility.ownerIds(ctx);
        return this.acceptances.list(
            ctx,
            args.programUuid,
            args.partnerUuid ?? null,
            owners,
            clampTake(args.take),
        );
    }

    @Transaction()
    @Mutation()
    @Allow(RECORD)
    async recordRebateProgramAcceptanceOnBehalf(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            programUuid: string;
            partnerUuid: string;
            termsVersion: number;
            note?: string | null;
        },
    ): Promise<RebateAcceptanceRow> {
        assertSeesPartners(ctx);
        await this.visibility.assertPartner(ctx, args.partnerUuid);
        return guarded(() =>
            this.acceptances.accept(ctx, args.programUuid, args.partnerUuid, args.termsVersion, {
                channel: 'manager-on-behalf',
                userId: ctx.activeUserId ? Number(ctx.activeUserId) : null,
                note: args.note?.trim() || null,
            }),
        );
    }
}
