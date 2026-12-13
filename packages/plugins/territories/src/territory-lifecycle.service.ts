import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, findBounded, withAggregateLock } from 'shared';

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
import { channelLockKey } from './member-limits';
import { TerritoryScopeService } from './territory-scope.service';
import { assigneeLockKey } from './territory-write.service';

const ASSIGNEE_RECORD_CEILING = 10_000;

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
        return this.underChannelLock(ctx, territoryId, async txCtx => {
            const repo = this.connection.getRepository(txCtx, Territory);
            const locked = await repo.findOneByOrFail({ id: territoryId });
            const today = todayIso();
            assertCanClose(locked.status, await this.usage(txCtx, territoryId, today));
            const assignees = this.connection.getRepository(txCtx, TerritoryAssignee);
            const records = await findBounded(
                assignees,
                { where: { territoryId } },
                ASSIGNEE_RECORD_CEILING,
            );
            const live = records.filter(r => r.validTo === null || r.validTo > today);
            // A record that has not covered a whole day yet is removed, the rest end today.
            await assignees.remove(live.filter(r => r.validFrom >= today));
            await assignees.save(
                records
                    .filter(r => r.validFrom < today && (r.validTo === null || r.validTo > today))
                    .map(record => Object.assign(record, { validTo: today })),
            );
            locked.status = 'inactive';
            return repo.save(locked);
        });
    }

    // Only a territory nothing was ever recorded under: an assignee record alone does not count.
    async remove(ctx: RequestContext, territoryId: number): Promise<boolean> {
        return this.underChannelLock(ctx, territoryId, async txCtx => {
            const [row] = await ctxQuery<Array<{ id: number }>>(
                this.connection,
                txCtx,
                'SELECT id FROM territory WHERE id = $1 FOR UPDATE',
                [territoryId],
            );
            if (!row) throw new EntityNotFoundError('Territory', territoryId);
            assertCanDelete(await this.history(txCtx, territoryId));
            const assignees = this.connection.getRepository(txCtx, TerritoryAssignee);
            await assignees.remove(
                await findBounded(assignees, { where: { territoryId } }, ASSIGNEE_RECORD_CEILING),
            );
            const repo = this.connection.getRepository(txCtx, Territory);
            await repo.remove(await repo.findOneByOrFail({ id: territoryId }));
            return true;
        });
    }

    // The channel lock the members, range and transfers take, then the territory one: a writer past its checks cannot land beside a close or delete.
    private async underChannelLock<T>(
        ctx: RequestContext,
        territoryId: number,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        const territory = await this.scopes.loadWritable(ctx, territoryId);
        return withAggregateLock(
            this.connection,
            ctx,
            channelLockKey(Number(territory.channelId)),
            outer => withAggregateLock(this.connection, outer, assigneeLockKey(territoryId), work),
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
               (SELECT count(*)::int FROM partner_territory_member
                 WHERE "territoryId" = $1 AND ("validTo" IS NULL OR "validTo" > $2::date)) AS members,
               (SELECT count(*)::int FROM territory_product_rule
                 WHERE "territoryId" = $1
                   AND ("validTo" IS NULL OR ("validTo" > $2::date AND "validTo" > "validFrom"))) AS rules,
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
               ((SELECT count(*) FROM partner_territory_member WHERE "territoryId" = $1)
                + (SELECT count(*) FROM territory_member WHERE "territoryId" = $1))::int AS members,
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
