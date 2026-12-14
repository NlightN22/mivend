import { Injectable } from '@nestjs/common';
import {
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import {
    STAFF_POSITION_LOCK_KEY,
    StaffPosition,
    StaffPositionHolder,
} from '@mivend/plugin-partners';
import { ctxQueryBounded, withAggregateLock } from 'shared';

import { AdministratorDirectory } from '../administrator-directory';
import { syncHolderFromDay } from '../assignee-change';
import { EffectiveDateService } from '../effective-date.service';
import { TerritoryAssignee } from '../entities/territory-assignee.entity';
import { TerritoryRefusalError } from '../territory-errors';
import { TerritoryScopeService } from '../territory-scope.service';
import { assigneeLockKey } from '../territory-write.service';
import { planHolderChange } from './holder-rules';
import { PositionAccessService } from './position-access.service';
import { assertInTeam, assertMayBeAssignee } from './team-guard';

const CHAIN_CEILING = 1_000;

@Injectable()
export class StaffPositionWriteService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly directory: AdministratorDirectory,
        private readonly access: PositionAccessService,
        private readonly dates: EffectiveDateService,
    ) {}

    // A new position reports to the given head (the caller by default); it starts vacant.
    async create(
        ctx: RequestContext,
        input: { name: string; headAdministratorId?: string | null },
    ): Promise<StaffPosition> {
        const name = input.name.trim();
        if (!name) throw new UserInputError('The name is required');
        const scope = await this.scopes.resolve(ctx);
        if (scope.kind === 'own') throw new ForbiddenError();
        const head = String(input.headAdministratorId || scope.administratorId || '') || null;
        if (head) await assertInTeam(this.directory, ctx, scope, head);
        return this.connection
            .getRepository(ctx, StaffPosition)
            .save(new StaffPosition({ name, headAdministratorId: head }));
    }

    // administratorId null vacates the position. It counts from today: the position and its territory records follow.
    async setHolder(
        ctx: RequestContext,
        positionId: number,
        administratorId: string | null,
    ): Promise<void> {
        const scope = await this.scopes.resolve(ctx);
        await withAggregateLock(this.connection, ctx, STAFF_POSITION_LOCK_KEY, async tx => {
            await this.access.assertVisible(tx, scope, positionId);
            const holder = await this.access.holderOf(tx, positionId);
            const team = scope.teamAdministratorIds;
            if (holder && team && !team.includes(holder)) {
                throw new TerritoryRefusalError('notInTeam');
            }
            if (administratorId !== null) {
                await assertInTeam(this.directory, tx, scope, administratorId);
                await assertMayBeAssignee(this.directory, tx, scope, administratorId);
            }
            const repo = this.connection.getRepository(tx, StaffPositionHolder);
            const records = await ctxQueryBounded<{
                id: number;
                administratorId: string;
                validFrom: string;
                validTo: string | null;
            }>(
                this.connection,
                tx,
                `SELECT "id", "administratorId", "validFrom"::text AS "validFrom", "validTo"::text AS "validTo"
                 FROM "staff_position_holder" WHERE "positionId" = $1`,
                [positionId],
                CHAIN_CEILING,
            );
            const today = this.dates.today();
            const plan = planHolderChange(
                records.map(r => ({ ...r, id: Number(r.id) })),
                administratorId,
                today,
                today,
            );
            if (administratorId !== null) {
                const [busy] = await this.access.heldBy(tx, administratorId);
                if (busy !== undefined && busy !== positionId)
                    throw new TerritoryRefusalError('holderInAnotherPosition');
            }
            if (plan.deleteId !== null) await repo.delete(plan.deleteId);
            if (plan.closeId !== null) await repo.update(plan.closeId, { validTo: plan.closeAt });
            if (plan.insert) {
                await repo.save(
                    new StaffPositionHolder({ positionId, validTo: null, ...plan.insert }),
                );
            }
            await this.connection
                .getRepository(tx, StaffPosition)
                .update(positionId, { administratorId });
            await this.syncTerritories(tx, positionId, administratorId, today);
        });
    }

    private async syncTerritories(
        tx: RequestContext,
        positionId: number,
        administratorId: string | null,
        today: string,
    ): Promise<void> {
        const rows = await ctxQueryBounded<{ territoryId: number }>(
            this.connection,
            tx,
            `SELECT DISTINCT "territoryId" FROM "territory_assignee"
             WHERE "positionId" = $1 AND ("validTo" IS NULL OR "validTo" > $2) ORDER BY "territoryId"`,
            [positionId, today],
            CHAIN_CEILING,
        );
        for (const { territoryId } of rows) {
            await withAggregateLock(this.connection, tx, assigneeLockKey(territoryId), locked =>
                syncHolderFromDay(
                    this.connection.getRepository(locked, TerritoryAssignee),
                    territoryId,
                    positionId,
                    administratorId,
                    today,
                ),
            );
        }
    }
}
