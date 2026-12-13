import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { EntityVersionScopeRegistry } from '@mivend/plugin-versioning';
import { findBounded } from 'shared';
import { In } from 'typeorm';

import { TerritoryAssignee } from './entities/territory-assignee.entity';
import { PartnerTerritoryMember } from './entities/partner-territory-member.entity';
import { TerritoryMember } from './entities/territory-member.entity';
import { TerritoryProductRule } from './entities/territory-product-rule.entity';
import { TerritoryRangeGainApplication } from './entities/territory-range-gain-application.entity';
import { TerritoryTransferRequest } from './entities/territory-transfer-request.entity';
import { TerritoryReadService } from './territory-read.service';

const ROW_CEILING = 100;

type ChildEntity =
    | typeof TerritoryMember
    | typeof PartnerTerritoryMember
    | typeof TerritoryAssignee
    | typeof TerritoryProductRule
    | typeof TerritoryRangeGainApplication;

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
        this.registry.register('PartnerTerritoryMember', (ctx, ids) =>
            this.visibleChildren(ctx, ids, PartnerTerritoryMember),
        );
        this.registry.register('TerritoryAssignee', (ctx, ids) =>
            this.visibleChildren(ctx, ids, TerritoryAssignee),
        );
        this.registry.register('TerritoryProductRule', (ctx, ids) =>
            this.visibleChildren(ctx, ids, TerritoryProductRule),
        );
        this.registry.register('TerritoryRangeGainApplication', (ctx, ids) =>
            this.visibleChildren(ctx, ids, TerritoryRangeGainApplication),
        );
        this.registry.register('TerritoryTransferRequest', (ctx, ids) =>
            this.visibleTransfers(ctx, ids),
        );
    }

    // A transfer is visible to whoever sees its source or its target territory.
    private async visibleTransfers(ctx: RequestContext, ids: string[]): Promise<Set<string>> {
        const numeric = ids.filter(id => /^\d+$/.test(id)).map(Number);
        if (numeric.length === 0) return new Set();
        const rows = await findBounded(
            this.connection.getRepository(ctx, TerritoryTransferRequest),
            {
                where: { id: In(numeric) },
                select: { id: true, fromTerritoryId: true, toTerritoryId: true },
            },
            ROW_CEILING,
        );
        const visible = await this.visibleTerritories(ctx, [
            ...new Set(rows.flatMap(r => [String(r.fromTerritoryId), String(r.toTerritoryId)])),
        ]);
        return new Set(
            rows
                .filter(
                    r =>
                        visible.has(String(r.fromTerritoryId)) ||
                        visible.has(String(r.toTerritoryId)),
                )
                .map(r => String(r.id)),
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
        entity: ChildEntity,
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
