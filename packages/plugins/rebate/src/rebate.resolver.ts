import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction, UserInputError } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import {
    RebateAgreementError,
    RebateAgreementService,
    type SaveDraftInput,
} from './rebate-agreement.service';
import type { RebateAgreementStatus } from './entities/rebate-agreement.entity';
import { RebateApprovalService } from './rebate-approval.service';
import { RebateReadService } from './rebate-read.service';
import { assertSeesPartners } from './rebate-identity';
import { RebateVersionService } from './rebate-version.service';
import { RebateVisibilityService } from './rebate-visibility.service';

const READ = CustomPermission.ReadRebate.Permission;
const MANAGE = CustomPermission.ManageRebateAgreement.Permission;
const SETTINGS = CustomPermission.ManageCommercialSettings.Permission;

async function guarded<T>(work: () => Promise<T>): Promise<T> {
    try {
        return await work();
    } catch (error) {
        if (error instanceof RebateAgreementError) {
            throw new UserInputError(
                `rebate.${error.code}${error.issues.length ? `:${error.issues.join(',')}` : ''}`,
            );
        }
        throw error;
    }
}

@Resolver()
export class RebateResolver {
    constructor(
        private readonly agreements: RebateAgreementService,
        private readonly approvals: RebateApprovalService,
        private readonly reads: RebateReadService,
        private readonly visibility: RebateVisibilityService,
        private readonly versions: RebateVersionService,
    ) {}

    @Query()
    @Allow(READ)
    async rebateAgreement(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<Record<string, unknown> | null> {
        assertSeesPartners(ctx);
        await this.visibility.assertAgreement(ctx, args.uuid);
        return this.reads.agreement(ctx, args.uuid);
    }

    @Query()
    @Allow(READ)
    async rebateAgreementsOfPartner(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerUuid: string; take?: number },
    ): Promise<Array<Record<string, unknown>>> {
        assertSeesPartners(ctx);
        await this.visibility.assertPartner(ctx, args.partnerUuid);
        return this.reads.agreementsOfPartner(ctx, args.partnerUuid, args.take);
    }

    @Query()
    @Allow(READ, SETTINGS)
    rebateTemplates(@Ctx() ctx: RequestContext): Promise<Array<Record<string, unknown>>> {
        return this.reads.templates(ctx);
    }

    @Query()
    @Allow(READ)
    async rebateProgress(
        @Ctx() ctx: RequestContext,
        @Args() args: { agreementUuid: string },
    ): Promise<unknown> {
        assertSeesPartners(ctx);
        await this.visibility.assertAgreement(ctx, args.agreementUuid);
        return this.reads.progress(ctx, args.agreementUuid);
    }

    @Query()
    @Allow(READ)
    async rebateSettlements(
        @Ctx() ctx: RequestContext,
        @Args() args: { agreementUuid: string; take?: number },
    ): Promise<Array<Record<string, unknown>>> {
        assertSeesPartners(ctx);
        await this.visibility.assertAgreement(ctx, args.agreementUuid);
        return this.reads.settlements(ctx, args.agreementUuid, args.take);
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    saveRebateAgreementDraft(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: SaveDraftInput },
    ): Promise<Record<string, unknown> | null> {
        const { input } = args;
        return guarded(async () => {
            assertSeesPartners(ctx);
            await this.visibility.assertPartner(ctx, input.partnerUuid);
            if (input.uuid) await this.visibility.assertAgreement(ctx, input.uuid);
            const uuid = await this.agreements.saveDraft(
                ctx,
                {
                    ...input,
                    limitAmount: input.limitAmount ?? null,
                    goalAmount: input.goalAmount ?? null,
                    goalPartnerCommitmentUuid: input.goalPartnerCommitmentUuid ?? null,
                },
                ctx.activeUserId ? Number(ctx.activeUserId) : null,
            );
            return this.reads.agreement(ctx, uuid);
        });
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    submitRebateAgreement(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<Record<string, unknown> | null> {
        return guarded(async () => {
            assertSeesPartners(ctx);
            await this.visibility.assertAgreement(ctx, args.uuid);
            await this.approvals.submit(ctx, args.uuid);
            return this.reads.agreement(ctx, args.uuid);
        });
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    newRebateAgreementVersion(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string; effectiveFrom: string },
    ): Promise<Record<string, unknown> | null> {
        return guarded(async () => {
            const uuid = await this.versions.create(
                ctx,
                args.uuid,
                args.effectiveFrom,
                ctx.activeUserId ? Number(ctx.activeUserId) : null,
            );
            return this.reads.agreement(ctx, uuid);
        });
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    suspendRebateAgreement(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<Record<string, unknown> | null> {
        return this.move(ctx, args.uuid, 'suspended');
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    resumeRebateAgreement(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<Record<string, unknown> | null> {
        return this.move(ctx, args.uuid, 'active');
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    endRebateAgreement(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<Record<string, unknown> | null> {
        return this.move(ctx, args.uuid, 'ended');
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    publishRebateAgreement(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string; published: boolean },
    ): Promise<Record<string, unknown> | null> {
        return guarded(async () => {
            assertSeesPartners(ctx);
            await this.visibility.assertAgreement(ctx, args.uuid);
            await this.agreements.setPublished(ctx, args.uuid, args.published);
            return this.reads.agreement(ctx, args.uuid);
        });
    }

    private move(
        ctx: RequestContext,
        uuid: string,
        to: RebateAgreementStatus,
    ): Promise<Record<string, unknown> | null> {
        return guarded(async () => {
            assertSeesPartners(ctx);
            await this.visibility.assertAgreement(ctx, uuid);
            await this.agreements.transition(ctx, uuid, to);
            return this.reads.agreement(ctx, uuid);
        });
    }
}
