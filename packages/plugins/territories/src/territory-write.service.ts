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

import { assertCloseDate, assertIsoDay, todayIso } from './date-rules';
import { Territory } from './entities/territory.entity';
import { TerritoryAssignee } from './entities/territory-assignee.entity';
import { AdministratorDirectory } from './administrator-directory';
import { canWriteTerritory, departmentSubtree } from './scope-rules';
import { TerritoryScopeService } from './territory-scope.service';
import type { CreateTerritoryInput } from './types';

const DEPARTMENT_CEILING = 5_000;
const CODE = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const assigneeLockKey = (territoryId: number): string => `territory:${territoryId}`;

@Injectable()
export class TerritoryWriteService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly directory: AdministratorDirectory,
    ) {}

    async create(ctx: RequestContext, input: CreateTerritoryInput): Promise<Territory> {
        const code = input.code.trim();
        const name = input.name.trim();
        const channel = input.channel.trim();
        if (!CODE.test(code))
            throw new UserInputError('The code is lower-case letters, digits and dashes');
        if (!name) throw new UserInputError('The name is required');
        if (!CODE.test(channel))
            throw new UserInputError(
                'The channel is a code of lower-case letters, digits and dashes',
            );
        const scope = await this.scopes.resolve(ctx);
        if (!canWriteTerritory(scope, { departmentErpId: input.departmentErpId })) {
            throw new ForbiddenError();
        }
        const validFrom = assertIsoDay(input.validFrom ?? todayIso(), 'validFrom');
        return withAggregateLock(this.connection, ctx, `territory-code:${code}`, async txCtx => {
            const department = await this.connection
                .getRepository(txCtx, Department)
                .findOneBy({ erpId: input.departmentErpId });
            if (!department) throw new UserInputError('Unknown department');
            const taken = await this.connection.getRepository(txCtx, Territory).existsBy({ code });
            if (taken) throw new UserInputError('The territory code is already used');
            const territory = await this.connection.getRepository(txCtx, Territory).save(
                new Territory({
                    code,
                    name,
                    channel,
                    departmentErpId: department.erpId,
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

    // The manager must belong to the territory's department or one below it.
    private async assertManagerInSubtree(
        ctx: RequestContext,
        administratorId: string,
        departmentErpId: string,
    ): Promise<void> {
        const departmentOf = await this.directory.departmentOf(ctx, administratorId);
        if (departmentOf === undefined) throw new UserInputError('Unknown manager');
        const departments = await findBounded(
            this.connection.getRepository(ctx, Department),
            {},
            DEPARTMENT_CEILING,
        );
        if (
            !departmentOf ||
            !departmentSubtree(departmentErpId, departments).includes(departmentOf)
        ) {
            throw new UserInputError('The manager is not in the department of the territory');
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
