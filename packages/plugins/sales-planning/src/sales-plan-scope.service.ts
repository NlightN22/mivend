import { Injectable } from '@nestjs/common';
import {
    Administrator,
    AdministratorService,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';
import { AccessScopeService, ReportingHierarchyService } from '@mivend/plugin-access-control';
import { findBounded } from 'shared';
import { In } from 'typeorm';

import { territoryIdsOfHeads } from './distribution-directory.service';
import type { PlanAccess } from './line-scope';

const GRANT_CEILING = 1_000;

export interface PlanScope {
    kind: 'own' | 'team' | 'all';
    administratorId: string | null;
    // The caller's own ERP id; the ERP user the head and manager lines are tied to.
    callerErpId: string | null;
    // The caller, granted managers and the reporting team: head and manager lines readable on their own account.
    readErpIds: Set<string>;
    // The caller and all subordinates at any depth, whatever department or branch; empty outside the team scope.
    teamErpIds: Set<string>;
    teamAdministratorIds: string[];
    // Territories the caller heads or whose head is in the caller's team: the distribution plan lines the caller reads.
    territoryIds?: Set<string>;
}

export const accessOf = (scope: PlanScope, plan: { ownerAdministratorId: string }): PlanAccess => ({
    kind: scope.kind,
    readErpIds: scope.readErpIds,
    writeErpId: scope.callerErpId,
    teamErpIds: scope.teamErpIds,
    territoryIds: scope.territoryIds,
    ownerInTeam: scope.teamAdministratorIds.includes(plan.ownerAdministratorId),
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
        private readonly hierarchy: ReportingHierarchyService,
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
        const readErpIds = new Set(ids.map(erpIdOf).filter((erpId): erpId is string => !!erpId));
        const base = {
            administratorId,
            callerErpId: administratorId ? erpIdOf(administratorId) : null,
        };
        if (scope.kind === 'department' && administratorId) {
            const team = await this.hierarchy.team(ctx, administratorId);
            return {
                ...base,
                kind: 'team',
                readErpIds: new Set([...readErpIds, ...team.erpIds]),
                teamErpIds: new Set(team.erpIds),
                teamAdministratorIds: team.administratorIds,
                territoryIds: await territoryIdsOfHeads(this.connection, ctx, [
                    administratorId,
                    ...team.administratorIds,
                ]),
            };
        }
        const kind = scope.kind === 'all' ? 'all' : 'own';
        return {
            ...base,
            kind,
            readErpIds,
            teamErpIds: new Set(),
            teamAdministratorIds: [],
            territoryIds:
                kind === 'own' && administratorId
                    ? await territoryIdsOfHeads(this.connection, ctx, [administratorId])
                    : new Set(),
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
