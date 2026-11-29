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

import { departmentSubtree, type PlanAccess } from './line-scope';

const DEPARTMENT_CEILING = 5_000;
const GRANT_CEILING = 1_000;

export interface PlanScope {
    kind: 'own' | 'department' | 'all';
    administratorId: string | null;
    // The caller's own ERP id; the ERP user the head and manager lines are tied to.
    callerErpId: string | null;
    // The caller plus granted managers: head and manager lines readable on their own account.
    readErpIds: Set<string>;
    // The caller's department and the ones below it; null for the whole company.
    departmentErpIds: string[] | null;
    rootDepartmentErpId: string | null;
}

export const accessOf = (
    scope: PlanScope,
    plan: { departmentErpId: string; ownerAdministratorId: string },
): PlanAccess => ({
    kind: scope.kind,
    readErpIds: scope.readErpIds,
    writeErpId: scope.callerErpId,
    departmentErpIds: scope.departmentErpIds ? new Set(scope.departmentErpIds) : null,
    rootDepartmentErpId: scope.rootDepartmentErpId,
    planDepartmentErpId: plan.departmentErpId,
    isOwner: scope.administratorId !== null && plan.ownerAdministratorId === scope.administratorId,
});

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
        const ids = [administratorId, ...(scope.grantedManagerIds ?? [])].filter(
            (id): id is string => id !== null,
        );
        const people = ids.length
            ? await findBounded(
                  this.connection.getRepository(ctx, Administrator),
                  { where: { id: In(ids) } },
                  GRANT_CEILING,
              )
            : [];
        const erpIdOf = (id: string): string | null =>
            (people.find(p => String(p.id) === id)?.customFields as ErpIdFields | undefined)
                ?.erpId ?? null;
        const base = {
            administratorId,
            callerErpId: administratorId ? erpIdOf(administratorId) : null,
            readErpIds: new Set(ids.map(erpIdOf).filter((erpId): erpId is string => !!erpId)),
        };
        if (scope.kind === 'all') {
            return { ...base, kind: 'all', departmentErpIds: null, rootDepartmentErpId: null };
        }
        if (scope.kind === 'department') {
            const departments = await findBounded(
                this.connection.getRepository(ctx, Department),
                {},
                DEPARTMENT_CEILING,
            );
            const root = scope.departmentId ?? null;
            return {
                ...base,
                kind: 'department',
                departmentErpIds: root ? departmentSubtree(root, departments) : [],
                rootDepartmentErpId: root,
            };
        }
        return { ...base, kind: 'own', departmentErpIds: null, rootDepartmentErpId: null };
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
