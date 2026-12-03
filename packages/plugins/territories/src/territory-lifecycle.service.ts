import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { todayIso } from './date-rules';
import { Territory } from './entities/territory.entity';
import { TerritoryAssignee } from './entities/territory-assignee.entity';
import {
    assertCanClose,
    assertCanDelete,
    normalizeTerritoryName,
    type TerritoryHistory,
    type TerritoryUsage,
} from './territory-lifecycle-rules';
import { TerritoryScopeService } from './territory-scope.service';
import { assigneeLockKey } from './territory-write.service';

@Injectable()
export class TerritoryLifecycleService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
    ) {}

    async rename(ctx: RequestContext, territoryId: number, name: string): Promise<Territory> {
        const next = normalizeTerritoryName(name);
        await this.scopes.loadWritable(ctx, territoryId);
        return withAggregateLock(
            this.connection,
            ctx,
            assigneeLockKey(territoryId),
            async txCtx => {
                const repo = this.connection.getRepository(txCtx, Territory);
                const locked = await repo.findOneByOrFail({ id: territoryId });
                locked.name = next;
                return repo.save(locked);
            },
        );
    }

    // Closes the territory and its open assignee record from today; it stays in history, plans and journal.
    async close(ctx: RequestContext, territoryId: number): Promise<Territory> {
        await this.scopes.loadWritable(ctx, territoryId);
        return withAggregateLock(
            this.connection,
            ctx,
            assigneeLockKey(territoryId),
            async txCtx => {
                const repo = this.connection.getRepository(txCtx, Territory);
                const locked = await repo.findOneByOrFail({ id: territoryId });
                const today = todayIso();
                assertCanClose(locked.status, await this.usage(txCtx, territoryId, today));
                await this.connection
                    .getRepository(txCtx, TerritoryAssignee)
                    .createQueryBuilder()
                    .update()
                    .set({ validTo: today })
                    .where('"territoryId" = :territoryId AND "validTo" IS NULL', { territoryId })
                    .execute();
                locked.status = 'inactive';
                return repo.save(locked);
            },
        );
    }

    // Only a territory nothing was ever recorded under: an assignee record alone does not count.
    async remove(ctx: RequestContext, territoryId: number): Promise<boolean> {
        await this.scopes.loadWritable(ctx, territoryId);
        return withAggregateLock(
            this.connection,
            ctx,
            assigneeLockKey(territoryId),
            async txCtx => {
                assertCanDelete(await this.history(txCtx, territoryId));
                await this.connection
                    .getRepository(txCtx, TerritoryAssignee)
                    .delete({ territoryId });
                await this.connection.getRepository(txCtx, Territory).delete({ id: territoryId });
                return true;
            },
        );
    }

    private async usage(
        ctx: RequestContext,
        territoryId: number,
        today: string,
    ): Promise<TerritoryUsage> {
        const [row] = await ctxQuery<Array<{ members: number; rules: number; transfers: number }>>(
            this.connection,
            ctx,
            `SELECT
               (SELECT count(*)::int FROM territory_member
                 WHERE "territoryId" = $1 AND ("validTo" IS NULL OR "validTo" > $2::date)) AS members,
               (SELECT count(*)::int FROM territory_product_rule
                 WHERE "territoryId" = $1 AND ("validTo" IS NULL OR "validTo" > $2::date)) AS rules,
               (SELECT count(*)::int FROM territory_transfer_request
                 WHERE ("fromTerritoryId" = $1 OR "toTerritoryId" = $1)
                   AND status IN ('draft', 'submitted')) AS transfers`,
            [territoryId, today],
        );
        return {
            openMembers: row.members,
            openRules: row.rules,
            pendingTransfers: row.transfers,
        };
    }

    private async history(ctx: RequestContext, territoryId: number): Promise<TerritoryHistory> {
        const [row] = await ctxQuery<TerritoryHistory[]>(
            this.connection,
            ctx,
            `SELECT
               (SELECT count(*)::int FROM territory_member WHERE "territoryId" = $1) AS members,
               (SELECT count(*)::int FROM territory_product_rule WHERE "territoryId" = $1) AS rules,
               (SELECT count(*)::int FROM territory_product_range WHERE "territoryId" = $1) AS ranges,
               (SELECT count(*)::int FROM territory_counterparty_product WHERE "territoryId" = $1) AS pairs,
               (SELECT count(*)::int FROM territory_transfer_request
                 WHERE "fromTerritoryId" = $1 OR "toTerritoryId" = $1) AS transfers,
               (SELECT count(*)::int FROM territory_product_violation
                 WHERE "territoryId" = $1 OR "otherTerritoryId" = $1) AS violations,
               (SELECT count(*)::int FROM sales_plan WHERE "territoryId" = $1) AS plans`,
            [territoryId],
        );
        return row;
    }
}
