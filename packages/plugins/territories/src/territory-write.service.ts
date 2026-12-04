import { Injectable } from '@nestjs/common';
import {
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { Department } from '@mivend/plugin-access-control';
import { withAggregateLock } from 'shared';
import { IsNull } from 'typeorm';

import { entityId } from './entity-id';
import { assertCloseDate, assertIsoDay, todayIso } from './date-rules';
import { SalesChannel } from './entities/sales-channel.entity';
import { Territory } from './entities/territory.entity';
import { TerritoryAssignee } from './entities/territory-assignee.entity';
import { AdministratorDirectory, type AssigneeCandidate } from './administrator-directory';
import { canCreateTerritory } from './scope-rules';
import { TerritoryRefusalError } from './territory-errors';
import { TerritoryScopeService } from './territory-scope.service';
import { TERRITORY_TYPES, type CreateTerritoryInput, type TerritoryScope } from './types';

export const assigneeLockKey = (territoryId: number): string => `territory:${territoryId}`;

@Injectable()
export class TerritoryWriteService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly directory: AdministratorDirectory,
    ) {}

    async create(ctx: RequestContext, input: CreateTerritoryInput): Promise<Territory> {
        const name = input.name.trim();
        if (!name) throw new UserInputError('The name is required');
        const type = input.type ?? 'primary';
        if (!TERRITORY_TYPES.includes(type)) throw new UserInputError('Unknown territory type');
        const scope = await this.scopes.resolve(ctx);
        const validFrom = assertIsoDay(input.validFrom ?? todayIso(), 'validFrom');
        // The API decodes ID inputs to numbers; team ids and stored ids are strings.
        const headId = String(input.headAdministratorId || scope.administratorId || '');
        const assigneeId = String(input.assigneeAdministratorId || '');
        if (!headId) throw new UserInputError('The head is required');
        if (!canCreateTerritory(scope, headId)) throw new ForbiddenError();
        return this.connection.withTransaction(ctx, async txCtx => {
            const department = await this.connection
                .getRepository(txCtx, Department)
                .findOneBy({ erpId: input.departmentErpId });
            if (!department) throw new TerritoryRefusalError('unknownDepartment');
            const channel = await this.connection.getRepository(txCtx, SalesChannel).findOne({
                where: { id: entityId(input.channelId) },
                lock: { mode: 'pessimistic_read' },
            });
            if (!channel) throw new UserInputError('Unknown sales channel');
            if (!channel.active) throw new TerritoryRefusalError('channelInactive');
            await this.assertInTeam(txCtx, scope, headId);
            const territory = await this.connection.getRepository(txCtx, Territory).save(
                new Territory({
                    name,
                    channelId: Number(channel.id),
                    departmentErpId: department.erpId,
                    headAdministratorId: headId,
                    status: 'active',
                    type,
                }),
            );
            if (assigneeId) {
                await this.assign(txCtx, Number(territory.id), assigneeId, validFrom, scope);
            }
            return territory;
        });
    }

    async setHead(
        ctx: RequestContext,
        territoryId: number,
        administratorId: string,
    ): Promise<Territory> {
        await this.scopes.loadWritable(ctx, territoryId);
        const scope = await this.scopes.resolve(ctx);
        return withAggregateLock(
            this.connection,
            ctx,
            assigneeLockKey(territoryId),
            async txCtx => {
                await this.assertInTeam(txCtx, scope, administratorId);
                const repo = this.connection.getRepository(txCtx, Territory);
                const locked = await repo.findOneByOrFail({ id: territoryId });
                locked.headAdministratorId = administratorId;
                return repo.save(locked);
            },
        );
    }

    async setAssignee(
        ctx: RequestContext,
        territoryId: number,
        administratorId: string,
        validFromInput?: string | null,
    ): Promise<TerritoryAssignee> {
        await this.scopes.loadWritable(ctx, territoryId);
        const scope = await this.scopes.resolve(ctx);
        const validFrom = assertIsoDay(validFromInput ?? todayIso(), 'validFrom');
        return this.assign(ctx, territoryId, administratorId, validFrom, scope);
    }

    // The head or the manager must be the caller or somebody below them in the reporting hierarchy.
    private async assertInTeam(
        ctx: RequestContext,
        scope: TerritoryScope,
        administratorId: string,
    ): Promise<void> {
        if ((await this.directory.departmentOf(ctx, administratorId)) === undefined) {
            throw new UserInputError('Unknown administrator');
        }
        if (scope.teamAdministratorIds && !scope.teamAdministratorIds.includes(administratorId)) {
            throw new TerritoryRefusalError('notInTeam');
        }
    }

    async assigneeCandidates(ctx: RequestContext): Promise<AssigneeCandidate[]> {
        const scope = await this.scopes.resolve(ctx);
        if (scope.kind === 'own') throw new ForbiddenError();
        return this.directory.candidates(ctx, scope.teamAdministratorIds);
    }

    // Whom assertInTeam accepts as a head: the caller's team, everybody for the whole-company scope.
    async headCandidates(ctx: RequestContext): Promise<AssigneeCandidate[]> {
        const scope = await this.scopes.resolve(ctx);
        if (scope.kind === 'own') throw new ForbiddenError();
        return this.directory.people(ctx, scope.teamAdministratorIds);
    }

    // Only a holder of the assignee right can be responsible for a territory.
    private async assertMayBeAssignee(
        ctx: RequestContext,
        administratorId: string,
        scope: TerritoryScope,
    ): Promise<void> {
        const found = await this.directory.candidates(
            ctx,
            scope.teamAdministratorIds,
            administratorId,
        );
        if (found.length === 0) {
            throw new TerritoryRefusalError('cannotBeAssignee');
        }
    }

    // Closes the open record at the date and opens the new one from it: no gap, no overlap.
    private assign(
        ctx: RequestContext,
        territoryId: number,
        administratorId: string,
        validFrom: string,
        scope: TerritoryScope,
    ): Promise<TerritoryAssignee> {
        return withAggregateLock(
            this.connection,
            ctx,
            assigneeLockKey(territoryId),
            async txCtx => {
                const repo = this.connection.getRepository(txCtx, TerritoryAssignee);
                await this.assertInTeam(txCtx, scope, administratorId);
                await this.assertMayBeAssignee(txCtx, administratorId, scope);
                const open = await repo.findOneBy({ territoryId, validTo: IsNull() });
                if (open) {
                    if (open.administratorId === administratorId) return open;
                    assertCloseDate(open, validFrom);
                    open.validTo = validFrom;
                    await repo.save(open);
                }
                return repo.save(
                    new TerritoryAssignee({
                        territoryId,
                        administratorId,
                        validFrom,
                        validTo: null,
                    }),
                );
            },
        );
    }
}
