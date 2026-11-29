import { Injectable } from '@nestjs/common';
import {
    AdministratorService,
    EntityNotFoundError,
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';
import { AccessScopeService, Department } from '@mivend/plugin-access-control';
import { findBounded } from 'shared';

import { Territory } from './entities/territory.entity';
import { canWriteTerritory, departmentSubtree, visibilityClause } from './scope-rules';
import type { TerritoryScope } from './types';

const DEPARTMENT_CEILING = 5_000;

// The territory resource scope of the caller, resolved to the department ids the territory rows carry.
@Injectable()
export class TerritoryScopeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accessScope: AccessScopeService,
        private readonly administrators: AdministratorService,
    ) {}

    async resolve(ctx: RequestContext): Promise<TerritoryScope> {
        const scope = await this.accessScope.resolveTerritoryScope(ctx);
        const administratorId = await this.administratorIdOf(ctx, scope.administratorId);
        if (scope.kind === 'all') return { kind: 'all', administratorId, departmentErpIds: null };
        if (scope.kind === 'department') {
            const departments = await findBounded(
                this.connection.getRepository(ctx, Department),
                {},
                DEPARTMENT_CEILING,
            );
            const root = scope.departmentId ?? null;
            return {
                kind: 'department',
                administratorId,
                departmentErpIds: root ? departmentSubtree(root, departments) : [],
            };
        }
        return { kind: 'own', administratorId, departmentErpIds: null };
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
