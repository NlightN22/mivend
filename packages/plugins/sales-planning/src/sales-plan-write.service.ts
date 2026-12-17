import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { TerritoryReadService } from '@mivend/plugin-territories';
import { withAggregateLock } from 'shared';

import { CompositionDropsLinesError } from './composition-errors';
import {
    DistributionPlanCreateService,
    type DistributionPlanArgs,
} from './distribution-plan-create.service';
import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { writesWholePlan } from './line-scope';
import type { LineDraft } from './line-tree';
import { SalesPlanNamesService, subjectKey } from './sales-plan-names.service';
import type { SalesPlanVersionDto } from './sales-plan-api.types';
import { toVersionDto } from './sales-plan-mapping';
import { SalesPlanPartnerAccessService } from './sales-plan-partner-access.service';
import { SalesPlanPartService } from './sales-plan-part.service';
import { SalesPlanLifecycleService } from './sales-plan-lifecycle.service';
import { SalesPlanReadService } from './sales-plan-read.service';
import { SalesPlanDepartmentsService } from './sales-plan-departments.service';
import { SalesPlanScopeService, accessOf, type PlanScope } from './sales-plan-scope.service';
import { SalesPlanService, planLockKey, type CreatePlanInput } from './sales-plan.service';
import { CompanyPlanCreateService, type CompanyPlanArgs } from './company-plan-create.service';
import { PlanPeriodOverlapError } from './territory-plan-period';

export interface CreateSalesPlanArgs extends CompanyPlanArgs, DistributionPlanArgs {
    departmentErpId?: string | null;
    territoryId?: string | null;
    ownerAdministratorId?: string | null;
}

const isDay = (value: Date): string => value.toISOString().slice(0, 10);
const UNIQUE_VIOLATION = '23505';

// Whole-plan writes belong to the plan owner and to the company-wide scope; line-level writes are in the line writer.
@Injectable()
export class SalesPlanWriteService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly plans: SalesPlanService,
        private readonly lifecycle: SalesPlanLifecycleService,
        private readonly scopes: SalesPlanScopeService,
        private readonly read: SalesPlanReadService,
        private readonly accessScope: AccessScopeService,
        private readonly partners: SalesPlanPartnerAccessService,
        private readonly parts: SalesPlanPartService,
        private readonly territories: TerritoryReadService,
        private readonly names: SalesPlanNamesService,
        private readonly departments: SalesPlanDepartmentsService,
        private readonly companyPlans: CompanyPlanCreateService,
        private readonly distribution?: DistributionPlanCreateService,
    ) {}

    // A territory plan follows the territory head, who must be in the caller's team; any other plan the team's departments.
    private async mayPlanFor(
        ctx: RequestContext,
        scope: PlanScope,
        department: string,
        territoryHead: string | undefined,
    ): Promise<boolean> {
        if (scope.kind === 'all') return true;
        if (territoryHead !== undefined) return scope.teamAdministratorIds.includes(territoryHead);
        return (await this.departments.teamDepartments(ctx, scope)).includes(department);
    }

    // A head plans for the departments of the own reporting team, the company-wide scope for any; a manager creates none.
    async create(ctx: RequestContext, args: CreateSalesPlanArgs): Promise<number> {
        const scope = await this.scopes.resolve(ctx);
        if (scope.kind === 'own') throw new ForbiddenError();
        const actor = this.actorOf(scope);
        const company = await this.companyPlans.createIfCompany(ctx, scope, actor, args);
        if (company !== null) return company;
        const distributed = await this.distribution?.createIfDistribution(ctx, scope, actor, args);
        if (distributed != null) return distributed;
        const territoryId = args.territoryId ? Number(args.territoryId) : null;
        const territory = territoryId
            ? await this.territoryOf(ctx, territoryId, args.departmentErpId)
            : null;
        const department =
            territory?.departmentErpId ??
            args.departmentErpId ??
            (await this.accessScope.getOwnDepartmentId(ctx)) ??
            null;
        if (!department) throw new UserInputError('Choose the department the plan is for');
        if (!(await this.mayPlanFor(ctx, scope, department, territory?.headAdministratorId))) {
            throw new ForbiddenError();
        }
        const parentPlanId = args.parentPlanId ? Number(args.parentPlanId) : null;
        if (parentPlanId !== null && !(await this.read.isVisible(ctx, scope, parentPlanId))) {
            throw new EntityNotFoundError('SalesPlan', args.parentPlanId as string);
        }
        // The head of a territory owns and authors its plans.
        const owner =
            territory?.headAdministratorId ??
            (scope.kind === 'all' ? (args.ownerAdministratorId ?? actor) : actor);
        const input: CreatePlanInput = {
            periodStart: isDay(args.periodStart),
            periodEnd: isDay(args.periodEnd),
            departmentErpId: department,
            territoryId,
            ownerAdministratorId: owner,
            parentPlanId,
            modelId: args.modelId ? Number(args.modelId) : null,
            basis: args.basis,
            kpiCodes: args.kpiCodes,
            companyLines: args.companyLines ?? [],
            createdByAdministratorId: actor,
        };
        try {
            const { plan } = await this.plans.createPlan(ctx, input);
            return plan.id as number;
        } catch (error) {
            if (error instanceof PlanPeriodOverlapError) throw await this.shown(ctx, scope, error);
            if (isUniqueViolation(error)) {
                throw new UserInputError('The department already has a plan for this period');
            }
            throw error;
        }
    }

    private async shown(
        ctx: RequestContext,
        scope: PlanScope,
        error: PlanPeriodOverlapError,
    ): Promise<PlanPeriodOverlapError> {
        const visible = await this.read.isVisible(ctx, scope, error.plan.planId);
        return visible ? new PlanPeriodOverlapError(error.plan, true) : error;
    }

    // The territory decides the department and the owner; the department scope check of the plan, not the territory visibility, gates the caller.
    private async territoryOf(
        ctx: RequestContext,
        territoryId: number,
        named: string | null | undefined,
    ): Promise<{ departmentErpId: string; headAdministratorId: string }> {
        const territory = await this.territories.getUnscoped(ctx, territoryId);
        if (!territory) throw new EntityNotFoundError('Territory', String(territoryId));
        if (named && named !== territory.departmentErpId) {
            throw new UserInputError(
                'The department of a territory plan is the territory department',
            );
        }
        return territory;
    }

    async saveLines(
        ctx: RequestContext,
        versionId: number,
        lines: ReadonlyArray<
            Omit<LineDraft, 'parentKey' | 'proposalAmount'> & {
                parentKey?: string | null;
                proposalAmount?: number | null;
            }
        >,
    ): Promise<SalesPlanVersionDto> {
        const version = await this.ownedVersion(ctx, versionId);
        await this.partners.assertVisible(
            ctx,
            lines.filter(line => line.kind === 'partner').map(line => line.subjectId),
        );
        // The check and the write share the plan lock, so a part cannot go up in between.
        await withAggregateLock(this.connection, ctx, planLockKey(version.planId), async txCtx => {
            if (await this.parts.hasParts(txCtx, versionId)) {
                throw new UserInputError('Parts were submitted: change the lines one by one');
            }
            await this.distribution?.assertLines(txCtx, version.planId, lines);
            await this.plans.saveLines(
                txCtx,
                versionId,
                lines.map(line => ({
                    ...line,
                    parentKey: line.parentKey ?? null,
                    proposalAmount: line.proposalAmount ?? null,
                })),
            );
        });
        return this.versionDto(ctx, versionId);
    }

    async revise(
        ctx: RequestContext,
        planId: number,
        justification: string | null,
    ): Promise<SalesPlanVersionDto> {
        const scope = await this.scopes.resolve(ctx);
        const plan = await this.connection.getRepository(ctx, SalesPlan).findOneBy({ id: planId });
        if (!plan || !(await this.read.isVisible(ctx, scope, planId))) {
            throw new EntityNotFoundError('SalesPlan', String(planId));
        }
        this.assertOwns(scope, plan);
        try {
            const version = await this.plans.revise(
                ctx,
                planId,
                justification,
                this.actorOf(scope),
            );
            return await this.versionDto(ctx, version.id as number);
        } catch (error) {
            if (error instanceof PlanPeriodOverlapError) throw await this.shown(ctx, scope, error);
            throw error;
        }
    }

    async cancelDraft(ctx: RequestContext, versionId: number): Promise<SalesPlanVersionDto> {
        const version = await this.ownedVersion(ctx, versionId);
        await withAggregateLock(this.connection, ctx, planLockKey(version.planId), async txCtx => {
            if (await this.parts.hasParts(txCtx, versionId, ['submitted'])) {
                throw new UserInputError('A part of the plan is under approval');
            }
            await this.lifecycle.cancelDraft(txCtx, versionId);
        });
        return this.versionDto(ctx, versionId);
    }

    async refreshComposition(
        ctx: RequestContext,
        versionId: number,
        confirmDrop: string | null = null,
    ): Promise<SalesPlanVersionDto> {
        await this.ownedVersion(ctx, versionId);
        try {
            await this.plans.refreshComposition(ctx, versionId, confirmDrop);
        } catch (error) {
            if (error instanceof CompositionDropsLinesError) await this.nameDropped(ctx, error);
            throw error;
        }
        return this.versionDto(ctx, versionId);
    }

    private async nameDropped(
        ctx: RequestContext,
        error: CompositionDropsLinesError,
    ): Promise<void> {
        const names = await this.names.subjects(ctx, error.dropped);
        for (const line of error.dropped) {
            line.subjectName = names.get(subjectKey(line.kind, line.subjectId)) ?? null;
        }
    }

    // The whole-plan submit is the department package of every top line; the parts below go up on their own.
    async submit(
        ctx: RequestContext,
        versionId: number,
        acknowledged: readonly string[] = [],
    ): Promise<SalesPlanVersionDto> {
        await this.parts.submitVersion(ctx, versionId, acknowledged);
        return this.versionDto(ctx, versionId);
    }

    // A version of a plan the caller sees and answers for as a whole: its owner, or the company-wide scope.
    private async ownedVersion(ctx: RequestContext, versionId: number): Promise<SalesPlanVersion> {
        const scope = await this.scopes.resolve(ctx);
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneBy({ id: versionId });
        if (!version || !(await this.read.isVisible(ctx, scope, version.planId))) {
            throw new EntityNotFoundError('SalesPlanVersion', String(versionId));
        }
        const plan = await this.connection
            .getRepository(ctx, SalesPlan)
            .findOneByOrFail({ id: version.planId });
        this.assertOwns(scope, plan);
        return version;
    }

    private assertOwns(scope: PlanScope, plan: SalesPlan): void {
        if (!writesWholePlan(accessOf(scope, plan))) throw new ForbiddenError();
    }

    private actorOf(scope: PlanScope): string {
        if (!scope.administratorId) throw new ForbiddenError();
        return scope.administratorId;
    }

    async versionDto(ctx: RequestContext, versionId: number): Promise<SalesPlanVersionDto> {
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneByOrFail({ id: versionId });
        const plan = await this.connection
            .getRepository(ctx, SalesPlan)
            .findOneByOrFail({ id: version.planId });
        return toVersionDto(plan, version, true);
    }
}

function isUniqueViolation(error: unknown): boolean {
    const driver = (error as { driverError?: { code?: string }; code?: string } | null) ?? {};
    return (driver.driverError?.code ?? driver.code) === UNIQUE_VIOLATION;
}
