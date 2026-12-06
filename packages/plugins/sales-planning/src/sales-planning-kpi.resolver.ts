import { SliceSetApprovalService } from './slice-set-approval.service';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, Transaction, UserInputError } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import {
    SalesPlanKpiService,
    type SalesPlanKpiDto,
    type SalesPlanKpiInput,
} from './sales-plan-kpi.service';
import { SalesPlanVersionKpisService, type VersionKpiDto } from './sales-plan-version-kpis.service';
import {
    SliceSetService,
    type SliceMemberDto,
    type SliceMemberInput,
    type SliceSetDto,
} from './slice-set.service';
import { SliceMemberService } from './slice-member.service';
import { SliceSubjectSourcesService, type SubjectOption } from './slice-subject-sources.service';
import type { SliceDimension } from './types';

const READ = CustomPermission.ReadSalesPlans.Permission;
const MANAGE = CustomPermission.ManageSalesPlanKpis.Permission;

// KPI definitions and slice sets: read by every plan reader (the KPI names), changed by the KPI owner only.
@Resolver()
export class SalesPlanningKpiResolver {
    constructor(
        private readonly kpis: SalesPlanKpiService,
        private readonly sets: SliceSetService,
        private readonly approvals: SliceSetApprovalService,
        private readonly members: SliceMemberService,
        private readonly sources: SliceSubjectSourcesService,
        private readonly versionKpis: SalesPlanVersionKpisService,
    ) {}

    @Query()
    @Allow(READ)
    salesPlanKpis(
        @Ctx() ctx: RequestContext,
        @Args() args: { includeInactive?: boolean; search?: string },
    ): Promise<SalesPlanKpiDto[]> {
        const mayManage = ctx.userHasPermissions([MANAGE]);
        return this.kpis.list(ctx, {
            includeInactive: !!args.includeInactive && mayManage,
            search: args.search,
        });
    }

    @Query()
    @Allow(READ)
    salesPlanVersionKpis(
        @Ctx() ctx: RequestContext,
        @Args() args: { versionId: ID },
    ): Promise<VersionKpiDto[]> {
        return this.versionKpis.list(ctx, Number(args.versionId));
    }

    @Query()
    @Allow(READ)
    salesSliceSets(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            options?: { take?: number; skip?: number; search?: string; dimension?: SliceDimension };
        },
    ): Promise<{ items: SliceSetDto[]; totalItems: number }> {
        return this.sets.list(ctx, args.options ?? {});
    }

    @Query()
    @Allow(READ)
    salesSliceSet(
        @Ctx() ctx: RequestContext,
        @Args() args: { id?: ID; code?: string },
    ): Promise<SliceSetDto> {
        return this.sets.read(ctx, args);
    }

    @Query()
    @Allow(READ)
    salesSliceSetMembers(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            setId: ID;
            options?: { take?: number; skip?: number; search?: string; asOf?: Date };
        },
    ): Promise<{ items: SliceMemberDto[]; totalItems: number }> {
        return this.members.members(ctx, Number(args.setId), args.options ?? {});
    }

    @Query()
    @Allow(MANAGE)
    salesSliceSubjectOptions(
        @Ctx() ctx: RequestContext,
        @Args() args: { dimension: SliceDimension; search?: string; take?: number },
    ): Promise<SubjectOption[]> {
        if (args.dimension === 'product') {
            throw new UserInputError('A product set holds rules, not members');
        }
        return this.sources.search(ctx, args.dimension, args.search, args.take);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    createSalesSliceSet(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: { code?: string | null; name: string; dimension: SliceDimension } },
    ): Promise<SliceSetDto> {
        return this.sets.create(ctx, args.input);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    renameSalesSliceSet(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID; name: string },
    ): Promise<SliceSetDto> {
        return this.sets.rename(ctx, Number(args.id), args.name);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    async requestSalesSliceSetApproval(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID },
    ): Promise<SliceSetDto> {
        await this.approvals.request(ctx, Number(args.id));
        return this.sets.read(ctx, { id: args.id });
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    addSalesSliceMembers(
        @Ctx() ctx: RequestContext,
        @Args() args: { setId: ID; members: SliceMemberInput[] },
    ): Promise<SliceMemberDto[]> {
        return this.members.addMembers(ctx, Number(args.setId), args.members);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    endSalesSliceMember(
        @Ctx() ctx: RequestContext,
        @Args() args: { memberId: ID; validTo: Date },
    ): Promise<SliceMemberDto> {
        return this.members.endMember(ctx, Number(args.memberId), args.validTo);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    removeSalesSliceMember(
        @Ctx() ctx: RequestContext,
        @Args() args: { memberId: ID },
    ): Promise<boolean> {
        return this.members.removeMember(ctx, Number(args.memberId));
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    createSalesPlanKpi(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: SalesPlanKpiInput },
    ): Promise<SalesPlanKpiDto> {
        return this.kpis.create(ctx, args.input);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    updateSalesPlanKpi(
        @Ctx() ctx: RequestContext,
        @Args() args: { code: string; input: SalesPlanKpiInput },
    ): Promise<SalesPlanKpiDto> {
        return this.kpis.update(ctx, args.code, args.input);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    setSalesPlanKpiActive(
        @Ctx() ctx: RequestContext,
        @Args() args: { code: string; active: boolean },
    ): Promise<SalesPlanKpiDto> {
        return this.kpis.setActive(ctx, args.code, args.active);
    }
}
