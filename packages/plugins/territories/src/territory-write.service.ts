import { Injectable } from '@nestjs/common';
import {
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { Department } from '@mivend/plugin-access-control';
import { findBounded, withAggregateLock } from 'shared';
import { IsNull } from 'typeorm';

import { entityId } from './entity-id';
import { assertCloseDate, assertIsoDay, todayIso } from './date-rules';
import { SalesChannel } from './entities/sales-channel.entity';
import { Territory } from './entities/territory.entity';
import { TerritoryAssignee } from './entities/territory-assignee.entity';
import { AdministratorDirectory, type AssigneeCandidate } from './administrator-directory';
import { canWriteTerritory, departmentSubtree } from './scope-rules';
import { TerritoryScopeService } from './territory-scope.service';
import type { CreateTerritoryInput } from './types';

const DEPARTMENT_CEILING = 5_000;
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
        const scope = await this.scopes.resolve(ctx);
        if (!canWriteTerritory(scope, { departmentErpId: input.departmentErpId })) {
            throw new ForbiddenError();
        }
        const validFrom = assertIsoDay(input.validFrom ?? todayIso(), 'validFrom');
        const headId = input.headAdministratorId ?? scope.administratorId;
        if (!headId) throw new UserInputError('The head is required');
        return this.connection.withTransaction(ctx, async txCtx => {
            const department = await this.connection
                .getRepository(txCtx, Department)
                .findOneBy({ erpId: input.departmentErpId });
            if (!department) throw new UserInputError('Unknown department');
            const channel = await this.connection.getRepository(txCtx, SalesChannel).findOne({
                where: { id: entityId(input.channelId) },
                lock: { mode: 'pessimistic_read' },
            });
            if (!channel) throw new UserInputError('Unknown sales channel');
            if (!channel.active) throw new UserInputError('The sales channel is not active');
            await this.assertManagerInSubtree(txCtx, String(headId), department.erpId);
            const territory = await this.connection.getRepository(txCtx, Territory).save(
                new Territory({
                    name,
                    channelId: Number(channel.id),
                    departmentErpId: department.erpId,
                    headAdministratorId: String(headId),
                    status: 'active',
                }),
            );
            if (input.assigneeAdministratorId) {
                await this.assign(
                    txCtx,
                    Number(territory.id),
                    input.assigneeAdministratorId,
                    validFrom,
                    territory.departmentErpId,
                );
            }
            return territory;
        });
    }

    async setHead(
        ctx: RequestContext,
        territoryId: number,
        administratorId: string,
    ): Promise<Territory> {
        const territory = await this.scopes.loadWritable(ctx, territoryId);
        return withAggregateLock(
            this.connection,
            ctx,
            assigneeLockKey(territoryId),
            async txCtx => {
                await this.assertManagerInSubtree(
                    txCtx,
                    administratorId,
                    territory.departmentErpId,
                );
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
        const territory = await this.scopes.loadWritable(ctx, territoryId);
        const validFrom = assertIsoDay(validFromInput ?? todayIso(), 'validFrom');
        return this.assign(ctx, territoryId, administratorId, validFrom, territory.departmentErpId);
    }

    // The head or the manager must belong to the territory's department or one below it.
    private async assertManagerInSubtree(
        ctx: RequestContext,
        administratorId: string,
        departmentErpId: string,
    ): Promise<void> {
        const departmentOf = await this.directory.departmentOf(ctx, administratorId);
        if (departmentOf === undefined) throw new UserInputError('Unknown administrator');
        const departments = await findBounded(
            this.connection.getRepository(ctx, Department),
            {},
            DEPARTMENT_CEILING,
        );
        if (
            !departmentOf ||
            !departmentSubtree(departmentErpId, departments).includes(departmentOf)
        ) {
            throw new UserInputError('The administrator is not in the department of the territory');
        }
    }

    async assigneeCandidates(
        ctx: RequestContext,
        departmentErpId: string,
    ): Promise<AssigneeCandidate[]> {
        const scope = await this.scopes.resolve(ctx);
        if (!canWriteTerritory(scope, { departmentErpId })) throw new ForbiddenError();
        const departments = await findBounded(
            this.connection.getRepository(ctx, Department),
            {},
            DEPARTMENT_CEILING,
        );
        return this.directory.candidates(ctx, departmentSubtree(departmentErpId, departments));
    }

    // Only a holder of the assignee right can be responsible for a territory.
    private async assertMayBeAssignee(
        ctx: RequestContext,
        administratorId: string,
        departmentErpId: string,
    ): Promise<void> {
        const departments = await findBounded(
            this.connection.getRepository(ctx, Department),
            {},
            DEPARTMENT_CEILING,
        );
        const found = await this.directory.candidates(
            ctx,
            departmentSubtree(departmentErpId, departments),
            administratorId,
        );
        if (found.length === 0) {
            throw new UserInputError('The administrator cannot be the assignee of a territory');
        }
    }

    // Closes the open record at the date and opens the new one from it: no gap, no overlap.
    private assign(
        ctx: RequestContext,
        territoryId: number,
        administratorId: string,
        validFrom: string,
        departmentErpId: string,
    ): Promise<TerritoryAssignee> {
        return withAggregateLock(
            this.connection,
            ctx,
            assigneeLockKey(territoryId),
            async txCtx => {
                const repo = this.connection.getRepository(txCtx, TerritoryAssignee);
                await this.assertManagerInSubtree(txCtx, administratorId, departmentErpId);
                await this.assertMayBeAssignee(txCtx, administratorId, departmentErpId);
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
