import { Injectable } from '@nestjs/common';
import {
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { CustomPermission, Department } from '@mivend/plugin-access-control';
import { STAFF_POSITION_LOCK_KEY } from '@mivend/plugin-partners';
import { withAggregateLock } from 'shared';

import { entityId } from './entity-id';
import { assignFromDay } from './assignee-change';
import { EffectiveDateService } from './effective-date.service';
import { SalesChannel } from './entities/sales-channel.entity';
import { Territory } from './entities/territory.entity';
import { TerritoryAssignee } from './entities/territory-assignee.entity';
import { AdministratorDirectory, type AssigneeCandidate } from './administrator-directory';
import { assertHead, assertResponsible } from './head-rules';
import { canCreateTerritory } from './scope-rules';
import { PositionAccessService } from './positions/position-access.service';
import { assertInTeam, assertMayBeAssignee } from './positions/team-guard';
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
        private readonly dates: EffectiveDateService,
        private readonly positionAccess: PositionAccessService,
    ) {}

    async create(ctx: RequestContext, input: CreateTerritoryInput): Promise<Territory> {
        const name = input.name.trim();
        if (!name) throw new UserInputError('The name is required');
        const type = input.type ?? 'primary';
        if (!TERRITORY_TYPES.includes(type)) throw new UserInputError('Unknown territory type');
        const scope = await this.scopes.resolve(ctx);
        // The API decodes ID inputs to numbers; team ids and stored ids are strings.
        const headId = String(input.headAdministratorId || scope.administratorId || '');
        const assigneeId = String(input.assigneeAdministratorId || '');
        assertHead({
            requested: headId,
            mayAssign: this.mayAssignHead(ctx),
            callerId: scope.administratorId,
            currentHead: null,
        });
        assertResponsible(assigneeId);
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
            await assertInTeam(this.directory, txCtx, scope, headId);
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
            await this.assign(txCtx, Number(territory.id), assigneeId, scope);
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
        const mayAssign = this.mayAssignHead(ctx);
        return withAggregateLock(
            this.connection,
            ctx,
            assigneeLockKey(territoryId),
            async txCtx => {
                const repo = this.connection.getRepository(txCtx, Territory);
                const locked = await repo.findOneByOrFail({ id: territoryId });
                assertHead({
                    requested: administratorId,
                    mayAssign,
                    callerId: scope.administratorId,
                    currentHead: locked.headAdministratorId,
                });
                if (administratorId !== locked.headAdministratorId) {
                    await assertInTeam(this.directory, txCtx, scope, administratorId);
                }
                locked.headAdministratorId = administratorId;
                return repo.save(locked);
            },
        );
    }

    async setAssignee(
        ctx: RequestContext,
        territoryId: number,
        administratorId: string,
    ): Promise<TerritoryAssignee> {
        assertResponsible(administratorId);
        await this.scopes.loadWritable(ctx, territoryId);
        const scope = await this.scopes.resolve(ctx);
        return this.assign(ctx, territoryId, administratorId, scope);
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

    private mayAssignHead(ctx: RequestContext): boolean {
        return ctx.userHasPermissions([CustomPermission.AssignTerritoryHead.Permission]);
    }

    private assign(
        ctx: RequestContext,
        territoryId: number,
        administratorId: string,
        scope: TerritoryScope,
    ): Promise<TerritoryAssignee> {
        return this.underAssignmentLocks(ctx, territoryId, async txCtx => {
            await assertInTeam(this.directory, txCtx, scope, administratorId);
            await assertMayBeAssignee(this.directory, txCtx, scope, administratorId);
            const [held] = await this.positionAccess.heldBy(txCtx, administratorId);
            return this.record(txCtx, territoryId, {
                administratorId,
                positionId: held ?? null,
            });
        });
    }

    async setAssigneePosition(
        ctx: RequestContext,
        territoryId: number,
        positionId: number,
    ): Promise<TerritoryAssignee> {
        await this.scopes.loadWritable(ctx, territoryId);
        const scope = await this.scopes.resolve(ctx);
        return this.underAssignmentLocks(ctx, territoryId, async txCtx => {
            await this.positionAccess.assertVisible(txCtx, scope, positionId);
            const holder = await this.positionAccess.holderOf(txCtx, positionId);
            if (holder) await assertMayBeAssignee(this.directory, txCtx, scope, holder);
            return this.record(txCtx, territoryId, { administratorId: holder, positionId });
        });
    }

    // The positions lock first, then the territory one: a holder change takes them in the same order.
    private underAssignmentLocks(
        ctx: RequestContext,
        territoryId: number,
        work: (txCtx: RequestContext) => Promise<TerritoryAssignee>,
    ): Promise<TerritoryAssignee> {
        return withAggregateLock(this.connection, ctx, STAFF_POSITION_LOCK_KEY, positionsCtx =>
            withAggregateLock(this.connection, positionsCtx, assigneeLockKey(territoryId), work),
        );
    }

    private record(
        txCtx: RequestContext,
        territoryId: number,
        holder: { administratorId: string | null; positionId: number | null },
    ): Promise<TerritoryAssignee> {
        return assignFromDay(
            this.connection.getRepository(txCtx, TerritoryAssignee),
            territoryId,
            holder,
            this.dates.today(),
        );
    }
}
