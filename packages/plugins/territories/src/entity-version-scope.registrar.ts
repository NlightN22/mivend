import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { EntityVersionScopeRegistry } from '@mivend/plugin-versioning';
import { findBounded } from 'shared';
import { In } from 'typeorm';

import { TerritoryAssignee } from './entities/territory-assignee.entity';
import { TerritoryMember } from './entities/territory-member.entity';
import { TerritoryReadService } from './territory-read.service';

const ROW_CEILING = 100;

// The journal of a territory, its members and its assignees follows the territory scope.
@Injectable()
export class EntityVersionScopeRegistrar implements OnApplicationBootstrap {
    constructor(
        private readonly registry: EntityVersionScopeRegistry,
        private readonly connection: TransactionalConnection,
        private readonly read: TerritoryReadService,
    ) {}

    onApplicationBootstrap(): void {
        this.registry.register('Territory', (ctx, ids) => this.visibleTerritories(ctx, ids));
        this.registry.register('TerritoryMember', (ctx, ids) =>
            this.visibleChildren(ctx, ids, TerritoryMember),
        );
        this.registry.register('TerritoryAssignee', (ctx, ids) =>
            this.visibleChildren(ctx, ids, TerritoryAssignee),
        );
    }

    private async visibleTerritories(ctx: RequestContext, ids: string[]): Promise<Set<string>> {
        const numeric = ids.filter(id => /^\d+$/.test(id));
        const rows = await Promise.all(numeric.map(id => this.read.get(ctx, Number(id))));
        return new Set(numeric.filter((_, i) => rows[i]));
    }

    private async visibleChildren(
        ctx: RequestContext,
        ids: string[],
        entity: typeof TerritoryMember | typeof TerritoryAssignee,
    ): Promise<Set<string>> {
        const numeric = ids.filter(id => /^\d+$/.test(id)).map(Number);
        if (numeric.length === 0) return new Set();
        const rows = await findBounded(
            this.connection.getRepository(ctx, entity),
            { where: { id: In(numeric) } },
            ROW_CEILING,
        );
        const visible = await this.visibleTerritories(ctx, [
            ...new Set(rows.map(row => String(row.territoryId))),
        ]);
        return new Set(rows.filter(r => visible.has(String(r.territoryId))).map(r => String(r.id)));
    }
}
