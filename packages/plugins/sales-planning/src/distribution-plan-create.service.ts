import { Injectable } from '@nestjs/common';
import {
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';

import { DistributionDirectoryService } from './distribution-directory.service';
import { planModelKindCode } from './plan-model-kind';
import {
    DISTRIBUTION_MODEL_KIND,
    assertLinesFitPlan,
    distributionDrafts,
    type DistributionLineInput,
} from './distribution-plan-rules';
import type { LineDraft } from './line-tree';
import { modelKindCode } from './planning-model/plan-model-choice';
import type { PlanScope } from './sales-plan-scope.service';
import { SalesPlanService } from './sales-plan.service';
import type { PlanBasis } from './types';

export interface DistributionPlanArgs {
    periodStart: Date;
    periodEnd: Date;
    departmentErpId?: string | null;
    territoryId?: string | null;
    parentPlanId?: string | null;
    modelId?: string | null;
    basis: PlanBasis;
    kpiCodes: string[];
    distributionLines?: DistributionLineInput[] | null;
}

const isDay = (value: Date): string => value.toISOString().slice(0, 10);
const UNIQUE_VIOLATION = '23505';

// A distribution plan is company-wide data: the company-wide scope plans it, heads read the lines of their territories.
@Injectable()
export class DistributionPlanCreateService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly plans: SalesPlanService,
        private readonly directory: DistributionDirectoryService,
    ) {}

    // Null when the model is not a distribution model: the caller goes on with a department or territory plan.
    async createIfDistribution(
        ctx: RequestContext,
        scope: PlanScope,
        actor: string,
        args: DistributionPlanArgs,
    ): Promise<number | null> {
        const modelId = args.modelId ? Number(args.modelId) : null;
        const kind = modelId === null ? null : await modelKindCode(this.connection, ctx, modelId);
        if (kind !== DISTRIBUTION_MODEL_KIND) {
            if (args.distributionLines) {
                throw new UserInputError(
                    'Distribution lines belong to a plan of a distribution model',
                );
            }
            return null;
        }
        if (scope.kind !== 'all') throw new ForbiddenError();
        if (args.departmentErpId) {
            throw new UserInputError('A distribution plan has no department');
        }
        const drafts = distributionDrafts(args.distributionLines ?? []);
        try {
            return await this.connection.withTransaction(ctx, async txCtx => {
                await this.directory.assertUsable(
                    txCtx,
                    drafts.map(line => line.subjectId),
                );
                const { plan } = await this.plans.createPlan(txCtx, {
                    periodStart: isDay(args.periodStart),
                    periodEnd: isDay(args.periodEnd),
                    departmentErpId: null,
                    territoryId: args.territoryId ? Number(args.territoryId) : null,
                    parentPlanId: args.parentPlanId ? Number(args.parentPlanId) : null,
                    distributionDrafts: drafts,
                    ownerAdministratorId: actor,
                    modelId,
                    basis: args.basis,
                    kpiCodes: args.kpiCodes,
                    createdByAdministratorId: actor,
                });
                return plan.id as number;
            });
        } catch (error) {
            const driver =
                (error as { driverError?: { code?: string }; code?: string } | null) ?? {};
            if ((driver.driverError?.code ?? driver.code) === UNIQUE_VIOLATION) {
                throw new UserInputError('The model already has a plan for this month');
            }
            throw error;
        }
    }

    // Replacing the lines of a draft: kind of the lines against the kind of the plan, and the masters of the new ones.
    async assertLines(
        ctx: RequestContext,
        planId: number,
        lines: ReadonlyArray<Pick<LineDraft, 'kind' | 'subjectId'>>,
    ): Promise<void> {
        const distributionPlan =
            (await planModelKindCode(this.connection, ctx, planId)) === DISTRIBUTION_MODEL_KIND;
        assertLinesFitPlan(distributionPlan, lines);
        if (distributionPlan) {
            await this.directory.assertUsable(
                ctx,
                lines.map(line => line.subjectId),
            );
        }
    }
}
