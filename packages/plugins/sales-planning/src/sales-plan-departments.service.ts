import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Department } from '@mivend/plugin-access-control';
import { findBounded } from 'shared';
import { In } from 'typeorm';

import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanReadService } from './sales-plan-read.service';
import { SalesPlanScopeService } from './sales-plan-scope.service';

const DEPARTMENT_CEILING = 5_000;

export interface CreatableDepartment {
    erpId: string;
    name: string;
    planExists: boolean;
    existingPlanId: string | null;
}

// The departments the form offers: the caller's own subtree, or every active one for the company-wide scope.
@Injectable()
export class SalesPlanDepartmentsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: SalesPlanScopeService,
        private readonly read: SalesPlanReadService,
    ) {}

    // Cheap and bounded: by right and scope only, no department is read.
    async canCreate(ctx: RequestContext, mayEdit: boolean): Promise<boolean> {
        if (!mayEdit) return false;
        const scope = await this.scopes.resolve(ctx);
        if (scope.kind === 'all') return true;
        return scope.kind === 'department' && (scope.departmentErpIds?.length ?? 0) > 0;
    }

    async creatable(
        ctx: RequestContext,
        periodStart: Date,
        periodEnd: Date,
    ): Promise<CreatableDepartment[]> {
        const scope = await this.scopes.resolve(ctx);
        if (scope.kind === 'own') return [];
        const departments = await findBounded(
            this.connection.getRepository(ctx, Department),
            { where: { isActive: true }, order: { name: 'ASC' } },
            DEPARTMENT_CEILING,
        );
        const allowed = scope.departmentErpIds ? new Set(scope.departmentErpIds) : null;
        const offered = departments.filter(d => allowed === null || allowed.has(d.erpId));
        if (offered.length === 0) return [];
        const existing = await findBounded(
            this.connection.getRepository(ctx, SalesPlan),
            {
                where: {
                    periodStart: periodStart.toISOString().slice(0, 10),
                    periodEnd: periodEnd.toISOString().slice(0, 10),
                    departmentErpId: In(offered.map(d => d.erpId)),
                },
            },
            DEPARTMENT_CEILING,
        );
        const byDepartment = new Map(existing.map(plan => [plan.departmentErpId, plan]));
        const result: CreatableDepartment[] = [];
        for (const department of offered) {
            const plan = byDepartment.get(department.erpId);
            const visible = plan ? await this.read.isVisible(ctx, scope, plan.id as number) : false;
            result.push({
                erpId: department.erpId,
                name: department.name,
                planExists: plan !== undefined,
                existingPlanId: plan && visible ? String(plan.id) : null,
            });
        }
        return result;
    }
}
