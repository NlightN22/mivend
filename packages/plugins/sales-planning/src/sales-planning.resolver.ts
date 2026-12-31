import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import type {
    SalesPlanDto,
    SalesPlanLineDto,
    SalesPlanListOptions,
    SalesPlanListPage,
    SalesPlanPartDto,
    SalesPlanVersionDto,
} from './sales-plan-api.types';
import type { DiffRow } from './sales-plan-diff';
import { SalesPlanFactService, type SalesPlanFactDto } from './sales-plan-fact.service';
import { SalesPlanLineWriterService } from './sales-plan-line-writer.service';
import {
    SalesPlanDepartmentsService,
    type CreatableDepartment,
} from './sales-plan-departments.service';
import { SalesPlanPartService } from './sales-plan-part.service';
import { SalesPlanSubjectsService, type SubjectOption } from './sales-plan-subjects.service';
import { SalesPlanLinesService } from './sales-plan-lines.service';
import { SalesPlanReadService } from './sales-plan-read.service';
import { SalesPlanWriteService, type CreateSalesPlanArgs } from './sales-plan-write.service';
import type {
    LineChangeArgs,
    LineInputArgs,
    LineUpsertArgs,
} from './sales-plan-line-writer.service';
import type { PlanLineKind, PlanVersionStatus } from './types';

const READ = CustomPermission.ReadSalesPlans.Permission;
const EDIT = CustomPermission.EditSalesPlans.Permission;
const SUBMIT = CustomPermission.SubmitSalesPlans.Permission;

@Resolver()
export class SalesPlanningResolver {
    constructor(
        private readonly read: SalesPlanReadService,
        private readonly lines: SalesPlanLinesService,
        private readonly write: SalesPlanWriteService,
        private readonly fact: SalesPlanFactService,
        private readonly lineWriter: SalesPlanLineWriterService,
        private readonly departments: SalesPlanDepartmentsService,
        private readonly subjects: SalesPlanSubjectsService,
        private readonly parts: SalesPlanPartService,
    ) {}

    @Query()
    @Allow(READ)
    salesPlans(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: SalesPlanListOptions },
    ): Promise<SalesPlanListPage> {
        return this.read.list(ctx, args.options, ctx.userHasPermissions([EDIT]));
    }

    @Query()
    @Allow(READ)
    salesPlanStatusCounts(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: SalesPlanListOptions },
    ): Promise<Array<{ status: PlanVersionStatus; count: number }>> {
        return this.read.statusCounts(ctx, args.options);
    }

    @Query()
    @Allow(READ)
    salesPlan(@Ctx() ctx: RequestContext, @Args() args: { id: ID }): Promise<SalesPlanDto | null> {
        return this.read.plan(ctx, Number(args.id), ctx.userHasPermissions([EDIT]));
    }

    @Query()
    @Allow(READ)
    salesPlanVersions(
        @Ctx() ctx: RequestContext,
        @Args() args: { planId: ID },
    ): Promise<SalesPlanVersionDto[]> {
        return this.read.versions(ctx, Number(args.planId));
    }

    @Query()
    @Allow(READ)
    salesPlanLines(
        @Ctx() ctx: RequestContext,
        @Args()
        args: { versionId: ID; metric: string; parentLineId?: ID; skip?: number; take?: number },
    ): Promise<SalesPlanLineDto[]> {
        return this.lines.lines(
            ctx,
            Number(args.versionId),
            args.metric,
            args.parentLineId ? Number(args.parentLineId) : null,
            args,
            ctx.userHasPermissions([EDIT]),
        );
    }

    @Query()
    @Allow(READ)
    async salesPlanCapabilities(
        @Ctx() ctx: RequestContext,
    ): Promise<{ canCreate: boolean; canCreateCompany: boolean }> {
        const mayEdit = ctx.userHasPermissions([EDIT]);
        return {
            canCreate: await this.departments.canCreate(ctx, mayEdit),
            canCreateCompany: await this.departments.canCreateCompany(ctx, mayEdit),
        };
    }

    @Query()
    @Allow(EDIT)
    salesPlanCreatableDepartments(
        @Ctx() ctx: RequestContext,
        @Args() args: { periodStart: Date; periodEnd: Date },
    ): Promise<CreatableDepartment[]> {
        return this.departments.creatable(ctx, args.periodStart, args.periodEnd);
    }

    @Query()
    @Allow(READ)
    salesPlanSubjectOptions(
        @Ctx() ctx: RequestContext,
        @Args() args: { kind: PlanLineKind; search?: string; take?: number },
    ): Promise<SubjectOption[]> {
        return this.subjects.options(ctx, args.kind, args.search, args.take);
    }

    @Query()
    @Allow(READ)
    async salesPlanMetrics(
        @Ctx() ctx: RequestContext,
    ): Promise<Array<{ code: string; name: string; additive: boolean; factAvailable: boolean }>> {
        const metrics = await this.read.metrics(ctx);
        return metrics
            .filter(metric => metric.active)
            .map(metric => ({
                code: metric.code,
                name: metric.name,
                additive: metric.additive,
                factAvailable: metric.factSource !== null,
            }));
    }

    @Query()
    @Allow(READ)
    salesPlanFact(
        @Ctx() ctx: RequestContext,
        @Args() args: { versionId: ID; parentLineId?: ID },
    ): Promise<SalesPlanFactDto> {
        return this.fact.fact(
            ctx,
            Number(args.versionId),
            args.parentLineId ? Number(args.parentLineId) : null,
            ctx.userHasPermissions([CustomPermission.ReadAnalytics.Permission]),
        );
    }

    @Query()
    @Allow(READ)
    salesPlanVersionDiff(
        @Ctx() ctx: RequestContext,
        @Args() args: { fromVersionId: ID; toVersionId: ID },
    ): Promise<DiffRow[]> {
        return this.lines.versionDiff(ctx, Number(args.fromVersionId), Number(args.toVersionId));
    }

    @Query()
    @Allow(READ)
    salesPlanParts(
        @Ctx() ctx: RequestContext,
        @Args() args: { versionId: ID },
    ): Promise<SalesPlanPartDto[]> {
        return this.parts.list(ctx, Number(args.versionId), ctx.userHasPermissions([SUBMIT]));
    }

    @Mutation()
    @Transaction()
    @Allow(SUBMIT)
    async submitSalesPlanPart(
        @Ctx() ctx: RequestContext,
        @Args() args: { anchorLineId: ID; acknowledgedRangeChanges?: string[] },
    ): Promise<SalesPlanPartDto> {
        const anchor = Number(args.anchorLineId);
        await this.parts.submit(ctx, anchor, args.acknowledgedRangeChanges ?? []);
        return this.parts.partOf(ctx, anchor);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async createSalesPlan(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: CreateSalesPlanArgs },
    ): Promise<SalesPlanDto | null> {
        const id = await this.write.create(ctx, args.input);
        return this.read.plan(ctx, id, true);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    saveSalesPlanLines(
        @Ctx() ctx: RequestContext,
        @Args() args: { versionId: ID; lines: LineInputArgs[] },
    ): Promise<SalesPlanVersionDto> {
        return this.write.saveLines(ctx, Number(args.versionId), args.lines);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    changeSalesPlanLinesUnder(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            versionId: ID;
            parentLineId: ID;
            upserts: LineUpsertArgs[];
            removeLineIds: ID[];
        },
    ): Promise<SalesPlanVersionDto> {
        return this.lineWriter.changeUnder(
            ctx,
            Number(args.versionId),
            Number(args.parentLineId),
            args.upserts,
            args.removeLineIds.map(String),
        );
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    updateSalesPlanLines(
        @Ctx() ctx: RequestContext,
        @Args() args: { versionId: ID; changes: LineChangeArgs[] },
    ): Promise<SalesPlanVersionDto> {
        return this.lineWriter.updateLines(ctx, Number(args.versionId), args.changes);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    proposeSalesPlanLines(
        @Ctx() ctx: RequestContext,
        @Args() args: { versionId: ID; proposals: Array<{ lineId: ID; proposalAmount: number }> },
    ): Promise<SalesPlanVersionDto> {
        return this.lineWriter.propose(
            ctx,
            Number(args.versionId),
            args.proposals.map(p => ({
                lineId: String(p.lineId),
                proposalAmount: p.proposalAmount,
            })),
        );
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    reviseSalesPlan(
        @Ctx() ctx: RequestContext,
        @Args() args: { planId: ID; justification?: string },
    ): Promise<SalesPlanVersionDto> {
        return this.write.revise(ctx, Number(args.planId), args.justification ?? null);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    refreshSalesPlanComposition(
        @Ctx() ctx: RequestContext,
        @Args() args: { versionId: ID; confirmDrop?: string },
    ): Promise<SalesPlanVersionDto> {
        return this.write.refreshComposition(ctx, Number(args.versionId), args.confirmDrop ?? null);
    }

    @Mutation()
    @Transaction()
    @Allow(SUBMIT)
    submitSalesPlanVersion(
        @Ctx() ctx: RequestContext,
        @Args() args: { versionId: ID; acknowledgedRangeChanges?: string[] },
    ): Promise<SalesPlanVersionDto> {
        return this.write.submit(ctx, Number(args.versionId), args.acknowledgedRangeChanges ?? []);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    cancelSalesPlanDraft(
        @Ctx() ctx: RequestContext,
        @Args() args: { versionId: ID },
    ): Promise<SalesPlanVersionDto> {
        return this.write.cancelDraft(ctx, Number(args.versionId));
    }
}
