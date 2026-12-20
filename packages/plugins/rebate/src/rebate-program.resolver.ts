import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';
import {
    AccessScopeService,
    CustomPermission,
    ownershipOwnerIds,
} from '@mivend/plugin-access-control';

import { guarded } from './rebate-program-guarded';
import { RebateProgramJoinService } from './rebate-program-join.service';
import { RebateProgramReadService } from './rebate-program-read.service';
import { RebateProgramService, type SaveProgramInput } from './rebate-program.service';
import { assertSeesPartners } from './rebate-identity';
import { RebateVisibilityService } from './rebate-visibility.service';

const READ = CustomPermission.ReadRebate.Permission;
const MANAGE = CustomPermission.ManageRebateProgram.Permission;

type Row = Record<string, unknown> | null;

@Resolver()
export class RebateProgramResolver {
    constructor(
        private readonly programs: RebateProgramService,
        private readonly joins: RebateProgramJoinService,
        private readonly reads: RebateProgramReadService,
        private readonly accessScope: AccessScopeService,
        private readonly visibility: RebateVisibilityService,
    ) {}

    @Query()
    @Allow(READ)
    rebateProgram(@Ctx() ctx: RequestContext, @Args() args: { uuid: string }): Promise<Row> {
        return this.reads.program(ctx, args.uuid);
    }

    @Query()
    @Allow(READ)
    async rebatePrograms(
        @Ctx() ctx: RequestContext,
        @Args() args: { take?: number; ownership?: string },
    ): Promise<Array<Record<string, unknown>>> {
        const owners = await ownershipOwnerIds(this.accessScope, ctx, args.ownership);
        return this.reads.programs(ctx, args.take, owners);
    }

    @Query()
    @Allow(READ)
    async rebateProgramParticipants(
        @Ctx() ctx: RequestContext,
        @Args() args: { programUuid: string; take?: number },
    ): Promise<Array<Record<string, unknown>>> {
        assertSeesPartners(ctx);
        const owners = await this.visibility.ownerIds(ctx);
        return this.reads.participants(ctx, args.programUuid, args.take, owners);
    }

    @Query()
    @Allow(READ)
    async rebateProgramProgress(
        @Ctx() ctx: RequestContext,
        @Args() args: { programUuid: string; partnerUuid: string },
    ): Promise<unknown> {
        assertSeesPartners(ctx);
        await this.visibility.assertPartner(ctx, args.partnerUuid);
        return this.reads.progress(ctx, args.programUuid, args.partnerUuid);
    }

    @Query()
    @Allow(READ)
    async rebateProgramOutsideScope(
        @Ctx() ctx: RequestContext,
        @Args() args: { programUuid: string; partnerUuid: string },
    ): Promise<boolean> {
        assertSeesPartners(ctx);
        await this.visibility.assertPartner(ctx, args.partnerUuid);
        return this.reads.outsideScope(ctx, args.programUuid, args.partnerUuid);
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    saveRebateProgramDraft(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: SaveProgramInput },
    ): Promise<Row> {
        const { input } = args;
        return guarded(async () => {
            const uuid = await this.programs.saveDraft(
                ctx,
                {
                    ...input,
                    limitPerParticipant: input.limitPerParticipant ?? null,
                    limitProgram: input.limitProgram ?? null,
                    goalAmount: input.goalAmount ?? null,
                    basePeriodFrom: input.basePeriodFrom ?? null,
                    basePeriodTo: input.basePeriodTo ?? null,
                    zeroBaseAllowed: input.zeroBaseAllowed ?? false,
                },
                ctx.activeUserId ? Number(ctx.activeUserId) : null,
            );
            return this.reads.program(ctx, uuid);
        });
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    suspendRebateProgram(@Ctx() ctx: RequestContext, @Args() args: { uuid: string }): Promise<Row> {
        return this.move(ctx, args.uuid, 'suspended');
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    resumeRebateProgram(@Ctx() ctx: RequestContext, @Args() args: { uuid: string }): Promise<Row> {
        return guarded(async () => {
            await this.programs.resume(ctx, args.uuid);
            return this.reads.program(ctx, args.uuid);
        });
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    endRebateProgram(@Ctx() ctx: RequestContext, @Args() args: { uuid: string }): Promise<Row> {
        return this.move(ctx, args.uuid, 'ended');
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    joinRebateProgram(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            programUuid: string;
            partnerUuid: string;
            goalAmount?: number | null;
            goalPartnerCommitmentUuid?: string | null;
            baseAmount?: number | null;
            comment?: string | null;
        },
    ): Promise<Row> {
        assertSeesPartners(ctx);
        return guarded(async () => {
            await this.visibility.assertPartner(ctx, args.partnerUuid);
            await this.joins.join(
                ctx,
                {
                    programUuid: args.programUuid,
                    partnerUuid: args.partnerUuid,
                    goalAmount: args.goalAmount ?? null,
                    goalPartnerCommitmentUuid: args.goalPartnerCommitmentUuid ?? null,
                    baseAmount: args.baseAmount ?? null,
                    comment: args.comment ?? null,
                },
                ctx.activeUserId ? Number(ctx.activeUserId) : null,
            );
            return this.reads.participation(ctx, args.programUuid, args.partnerUuid);
        });
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    exitRebateProgram(
        @Ctx() ctx: RequestContext,
        @Args() args: { programUuid: string; partnerUuid: string; exitDate?: string | null },
    ): Promise<Row> {
        assertSeesPartners(ctx);
        return guarded(async () => {
            await this.visibility.assertPartner(ctx, args.partnerUuid);
            await this.joins.exit(ctx, args.programUuid, args.partnerUuid, args.exitDate ?? null);
            return this.reads.participation(ctx, args.programUuid, args.partnerUuid);
        });
    }

    private move(ctx: RequestContext, uuid: string, to: 'suspended' | 'ended'): Promise<Row> {
        return guarded(async () => {
            await this.programs.transition(ctx, uuid, to);
            return this.reads.program(ctx, uuid);
        });
    }
}
