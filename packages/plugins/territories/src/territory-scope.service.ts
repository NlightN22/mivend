import { Injectable } from '@nestjs/common';
import {
    AdministratorService,
    EntityNotFoundError,
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';
import { AccessScopeService, ReportingHierarchyService } from '@mivend/plugin-access-control';

import { Territory } from './entities/territory.entity';
import { canWriteTerritory, visibilityClause } from './scope-rules';
import type { TerritoryScope } from './types';

// The territory resource scope of the caller, resolved to the administrator ids of the caller's team.
@Injectable()
export class TerritoryScopeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accessScope: AccessScopeService,
        private readonly administrators: AdministratorService,
        private readonly hierarchy: ReportingHierarchyService,
    ) {}

    async resolve(ctx: RequestContext): Promise<TerritoryScope> {
        const scope = await this.accessScope.resolveTerritoryScope(ctx);
        const administratorId = await this.administratorIdOf(ctx, scope.administratorId);
        if (scope.kind === 'all')
            return { kind: 'all', administratorId, teamAdministratorIds: null, teamErpIds: null };
        if (scope.kind === 'department') {
            const team = administratorId
                ? await this.hierarchy.team(ctx, administratorId)
                : { administratorIds: [], erpIds: [] };
            return {
                kind: 'team',
                administratorId,
                teamAdministratorIds: team.administratorIds,
                teamErpIds: team.erpIds,
            };
        }
        return { kind: 'own', administratorId, teamAdministratorIds: null, teamErpIds: null };
    }

    // A visible territory the caller may not change is Forbidden; an invisible one answers as missing.
    async loadWritable(ctx: RequestContext, id: number): Promise<Territory> {
        const scope = await this.resolve(ctx);
        const qb = this.connection
            .getRepository(ctx, Territory)
            .createQueryBuilder('t')
            .where('"t"."id" = :id', { id });
        const visibility = visibilityClause(scope);
        if (visibility) qb.andWhere(visibility.sql, visibility.params);
        const territory = await qb.getOne();
        if (!territory) throw new EntityNotFoundError('Territory', id);
        if (!canWriteTerritory(scope, territory)) throw new ForbiddenError();
        return territory;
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
