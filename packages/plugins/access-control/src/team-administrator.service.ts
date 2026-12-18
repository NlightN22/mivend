import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { Administrator, RequestContext, TransactionalConnection } from '@vendure/core';
import { FindOptionsWhere, In, IsNull } from 'typeorm';

import { AccessScopeService } from './access-scope.service';
import { ReportingHierarchyService } from './hierarchy/reporting-hierarchy.service';
import { AccessScope } from './types';

const TEAM_LIST_LIMIT = 200;

export type TeamBranchScope =
    | { kind: 'all' }
    | { kind: 'none' }
    | { kind: 'branch'; branchId: string | null; subordinateIds: string[] };

// Vendure 3.7.3's findAll hides administrators whose roles the caller could not grant, so the team
// is read directly: 'all' sees every live administrator, others their branch plus every reporting subordinate.
@Injectable()
export class TeamAdministratorService {
    constructor(
        private connection: TransactionalConnection,
        private accessScopeService: AccessScopeService,
        private hierarchy: ReportingHierarchyService,
    ) {}

    async resolveBranch(ctx: RequestContext): Promise<TeamBranchScope> {
        return this.branchFor(ctx, await this.accessScopeService.resolveCounterpartyScope(ctx));
    }

    // 'all' sees every branch; otherwise the caller's branch and everybody below them in the hierarchy.
    async branchFor(ctx: RequestContext, scope: AccessScope): Promise<TeamBranchScope> {
        if (scope.kind === 'all') return { kind: 'all' };
        const branchId =
            scope.kind === 'department' ? scope.branchId : await this.callerBranchId(ctx, scope);
        const subordinateIds =
            scope.administratorId == null
                ? []
                : (await this.hierarchy.team(ctx, scope.administratorId)).administratorIds;
        if (branchId == null && subordinateIds.length === 0) return { kind: 'none' };
        return {
            kind: 'branch',
            branchId: branchId == null ? null : String(branchId),
            subordinateIds,
        };
    }

    async findTeam(ctx: RequestContext): Promise<Administrator[]> {
        const branch = await this.resolveBranch(ctx);
        if (branch.kind === 'none') return [];
        return this.connection.getRepository(ctx, Administrator).find({
            where: branch.kind === 'all' ? { deletedAt: IsNull() } : this.inScope(branch),
            relations: ['user', 'user.roles'],
            order: { id: 'ASC' },
            take: TEAM_LIST_LIMIT,
        });
    }

    private inScope(
        branch: Extract<TeamBranchScope, { kind: 'branch' }>,
        administratorId?: ID,
    ): FindOptionsWhere<Administrator>[] {
        const subordinates =
            administratorId == null
                ? branch.subordinateIds
                : branch.subordinateIds.filter(id => id === String(administratorId));
        const byHierarchy = subordinates.length
            ? [{ deletedAt: IsNull(), id: In(subordinates) }]
            : [];
        const byBranch =
            branch.branchId == null
                ? []
                : [
                      {
                          deletedAt: IsNull(),
                          customFields: { branchId: branch.branchId },
                          ...(administratorId != null && { id: administratorId }),
                      },
                  ];
        return [...byBranch, ...byHierarchy];
    }

    private async callerBranchId(
        ctx: RequestContext,
        scope: AccessScope,
    ): Promise<string | undefined> {
        if (scope.administratorId == null) return undefined;
        const caller = await this.connection
            .getRepository(ctx, Administrator)
            .findOne({ where: { id: scope.administratorId, deletedAt: IsNull() } });
        const customFields = caller?.customFields as { branchId?: string | null } | undefined;
        return customFields?.branchId ?? undefined;
    }

    async findLive(ctx: RequestContext, administratorId: ID): Promise<Administrator | undefined> {
        const admin = await this.connection
            .getRepository(ctx, Administrator)
            .findOne({ where: { id: administratorId, deletedAt: IsNull() } });
        return admin ?? undefined;
    }

    // Undefined unless the target is a live administrator of the caller's branch or below them in the hierarchy.
    async findAssignable(
        ctx: RequestContext,
        scope: AccessScope,
        administratorId: ID,
    ): Promise<Administrator | undefined> {
        const branch = await this.branchFor(ctx, scope);
        if (branch.kind === 'none') return undefined;
        if (branch.kind === 'all') return this.findLive(ctx, administratorId);
        const where = this.inScope(branch, administratorId);
        if (where.length === 0) return undefined;
        const admin = await this.connection.getRepository(ctx, Administrator).findOne({ where });
        return admin ?? undefined;
    }
}
