import { Injectable } from '@nestjs/common';
import {
    Administrator,
    AdministratorService,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';
import { AccessScopeService, Department } from '@mivend/plugin-access-control';
import { findBounded } from 'shared';
import { In } from 'typeorm';

import { departmentSubtree, type LinePlanScope } from './line-scope';

const DEPARTMENT_CEILING = 5_000;
const GRANT_CEILING = 1_000;

export interface PlanScope extends LinePlanScope {
    // Departments whose plans the caller may see in full; null for the whole company.
    departmentErpIds: string[] | null;
    administratorId: string | null;
}

interface ErpIdFields {
    erpId?: string | null;
}

// The salesPlan resource scope of the caller, resolved to the ERP ids the plan rows carry.
@Injectable()
export class SalesPlanScopeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accessScope: AccessScopeService,
        private readonly administrators: AdministratorService,
    ) {}

    async resolve(ctx: RequestContext): Promise<PlanScope> {
        const scope = await this.accessScope.resolveSalesPlanScope(ctx);
        const administratorId = await this.administratorIdOf(ctx, scope.administratorId);
        if (scope.kind === 'all') {
            return {
                kind: 'all',
                managerErpIds: new Set(),
                departmentErpIds: null,
                administratorId,
            };
        }
        if (scope.kind === 'department') {
            const departments = await findBounded(
                this.connection.getRepository(ctx, Department),
                {},
                DEPARTMENT_CEILING,
            );
            const root = scope.departmentId;
            return {
                kind: 'department',
                managerErpIds: new Set(),
                departmentErpIds: root ? departmentSubtree(root, departments) : [],
                administratorId,
            };
        }
        const ids = [administratorId, ...(scope.grantedManagerIds ?? [])].filter(
            (id): id is string => id !== null,
        );
        const managers = ids.length
            ? await findBounded(
                  this.connection.getRepository(ctx, Administrator),
                  { where: { id: In(ids) } },
                  GRANT_CEILING,
              )
            : [];
        const erpIds = managers
            .map(manager => (manager.customFields as ErpIdFields).erpId)
            .filter((erpId): erpId is string => !!erpId);
        return {
            kind: 'own',
            managerErpIds: new Set(erpIds),
            departmentErpIds: null,
            administratorId,
        };
    }

    // The scope of a superadmin carries no administrator id, so it is read from the signed-in user.
    private async administratorIdOf(
        ctx: RequestContext,
        fromScope: string | number | undefined,
    ): Promise<string | null> {
        if (fromScope != null) return String(fromScope);
        if (!ctx.activeUserId) return null;
        const administrator = await this.administrators.findOneByUserId(ctx, ctx.activeUserId);
        return administrator ? String(administrator.id) : null;
    }
}
