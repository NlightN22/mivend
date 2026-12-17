import { Injectable } from '@nestjs/common';
import {
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';

import { COMPANY_MODEL_KIND } from './company-plan-rules';
import { modelKindCode } from './planning-model/plan-model-choice';

import type { PlanScope } from './sales-plan-scope.service';
import { SalesPlanService, type CompanyLineInput } from './sales-plan.service';
import type { PlanBasis } from './types';

export interface CompanyPlanArgs {
    periodStart: Date;
    periodEnd: Date;
    departmentErpId?: string | null;
    territoryId?: string | null;
    parentPlanId?: string | null;
    basis: PlanBasis;
    kpiCodes: string[];
    companyLines?: CompanyLineInput[] | null;
}

const isDay = (value: Date): string => value.toISOString().slice(0, 10);
const UNIQUE_VIOLATION = '23505';

// A company plan is company-wide data, not hierarchy-scoped: only the company-wide scope plans and sees it.
@Injectable()
export class CompanyPlanCreateService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly plans: SalesPlanService,
    ) {}

    // Null when the model is not a company (financial) model: the caller goes on with a department plan.
    async createIfCompany(
        ctx: RequestContext,
        scope: PlanScope,
        actor: string,
        args: CompanyPlanArgs & { modelId?: string | null },
    ): Promise<number | null> {
        const modelId = args.modelId ? Number(args.modelId) : null;
        if (
            modelId === null ||
            (await modelKindCode(this.connection, ctx, modelId)) !== COMPANY_MODEL_KIND
        ) {
            return null;
        }
        if (scope.kind !== 'all') throw new ForbiddenError();
        if (args.departmentErpId || args.territoryId || args.parentPlanId) {
            throw new UserInputError('A company plan has no department, territory or parent plan');
        }
        try {
            const { plan } = await this.plans.createPlan(ctx, {
                periodStart: isDay(args.periodStart),
                periodEnd: isDay(args.periodEnd),
                departmentErpId: null,
                companyLines: args.companyLines ?? [],
                ownerAdministratorId: actor,
                modelId,
                basis: args.basis,
                kpiCodes: args.kpiCodes,
                createdByAdministratorId: actor,
            });
            return plan.id as number;
        } catch (error) {
            const driver =
                (error as { driverError?: { code?: string }; code?: string } | null) ?? {};
            if ((driver.driverError?.code ?? driver.code) === UNIQUE_VIOLATION) {
                throw new UserInputError('The model already has a plan for this month');
            }
            throw error;
        }
    }
}
