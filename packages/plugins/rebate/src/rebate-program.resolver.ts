import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction, UserInputError } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import type { RebateProgramStatus } from './entities/rebate-program.entity';
import { RebateProgramError } from './rebate-program-error';
import { RebateProgramJoinService } from './rebate-program-join.service';
import { RebateProgramReadService } from './rebate-program-read.service';
import { RebateProgramService, type SaveProgramInput } from './rebate-program.service';

const READ = CustomPermission.ReadRebate.Permission;
const MANAGE = CustomPermission.ManageRebateAgreement.Permission;

type Row = Record<string, unknown> | null;

async function guarded<T>(work: () => Promise<T>): Promise<T> {
    try {
        return await work();
    } catch (error) {
        if (error instanceof RebateProgramError) {
            throw new UserInputError(
                `rebate.${error.code}${error.issues.length ? `:${error.issues.join(',')}` : ''}`,
            );
        }
        throw error;
    }
}

@Resolver()
export class RebateProgramResolver {
    constructor(
        private readonly programs: RebateProgramService,
        private readonly joins: RebateProgramJoinService,
        private readonly reads: RebateProgramReadService,
    ) {}

    @Query()
    @Allow(READ)
    rebateProgram(@Ctx() ctx: RequestContext, @Args() args: { uuid: string }): Promise<Row> {
        return this.reads.program(ctx, args.uuid);
    }

    @Query()
    @Allow(READ)
    rebatePrograms(
        @Ctx() ctx: RequestContext,
        @Args() args: { take?: number },
    ): Promise<Array<Record<string, unknown>>> {
        return this.reads.programs(ctx, args.take);
    }

    @Query()
    @Allow(READ)
    rebateProgramParticipants(
        @Ctx() ctx: RequestContext,
        @Args() args: { programUuid: string; take?: number },
    ): Promise<Array<Record<string, unknown>>> {
        return this.reads.participants(ctx, args.programUuid, args.take);
    }

    @Query()
    @Allow(READ)
    rebateProgramProgress(
        @Ctx() ctx: RequestContext,
        @Args() args: { programUuid: string; partnerUuid: string },
    ): Promise<unknown> {
        return this.reads.progress(ctx, args.programUuid, args.partnerUuid);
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
    activateRebateProgram(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<Row> {
        return this.move(ctx, args.uuid, 'active');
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
            baseAmount?: number | null;
        },
    ): Promise<Row> {
        return guarded(async () => {
            await this.joins.join(
                ctx,
                {
                    programUuid: args.programUuid,
                    partnerUuid: args.partnerUuid,
                    goalAmount: args.goalAmount ?? null,
                    baseAmount: args.baseAmount ?? null,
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
        return guarded(async () => {
            await this.joins.exit(ctx, args.programUuid, args.partnerUuid, args.exitDate ?? null);
            return this.reads.participation(ctx, args.programUuid, args.partnerUuid);
        });
    }

    private move(ctx: RequestContext, uuid: string, to: RebateProgramStatus): Promise<Row> {
        return guarded(async () => {
            await this.programs.transition(ctx, uuid, to);
            return this.reads.program(ctx, uuid);
        });
    }
}
