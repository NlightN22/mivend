import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { entityId } from '../entity-id';
import { TerritoryReadService } from '../territory-read.service';
import { TerritoryWriteService } from '../territory-write.service';
import type { TerritoryAssigneeDto } from '../types';
import type {
    PositionListOptions,
    StaffPositionDto,
    TerritoryVacancyDto,
    VacancyListOptions,
} from './position-types';
import { StaffPositionReadService } from './staff-position-read.service';
import { StaffPositionWriteService } from './staff-position-write.service';

const READ = CustomPermission.ReadTerritories.Permission;
const EDIT = CustomPermission.EditTerritories.Permission;

@Resolver()
export class StaffPositionResolver {
    constructor(
        private readonly read: StaffPositionReadService,
        private readonly write: StaffPositionWriteService,
        private readonly territories: TerritoryReadService,
        private readonly territoryWrite: TerritoryWriteService,
    ) {}

    @Query()
    @Allow(EDIT)
    staffPositions(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: PositionListOptions },
    ): Promise<{ items: StaffPositionDto[]; totalItems: number }> {
        return this.read.list(ctx, args.options);
    }

    @Query()
    @Allow(READ)
    territoryVacancies(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: VacancyListOptions },
    ): Promise<{ items: TerritoryVacancyDto[]; totalItems: number }> {
        return this.read.vacancies(ctx, args.options);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async createStaffPosition(
        @Ctx() ctx: RequestContext,
        @Args() args: { name: string; headAdministratorId?: ID | null },
    ): Promise<StaffPositionDto> {
        const created = await this.write.create(ctx, {
            name: args.name,
            headAdministratorId: args.headAdministratorId ? String(args.headAdministratorId) : null,
        });
        return this.one(ctx, created.id);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async setStaffPositionHolder(
        @Ctx() ctx: RequestContext,
        @Args() args: { positionId: ID; administratorId: ID },
    ): Promise<StaffPositionDto> {
        const id = entityId(args.positionId);
        await this.write.setHolder(ctx, id, String(args.administratorId));
        return this.one(ctx, id);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async vacateStaffPosition(
        @Ctx() ctx: RequestContext,
        @Args() args: { positionId: ID },
    ): Promise<StaffPositionDto> {
        const id = entityId(args.positionId);
        await this.write.setHolder(ctx, id, null);
        return this.one(ctx, id);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async setTerritoryPosition(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID; positionId: ID },
    ): Promise<TerritoryAssigneeDto> {
        const row = await this.territoryWrite.setAssigneePosition(
            ctx,
            entityId(args.territoryId),
            entityId(args.positionId),
        );
        return (await this.territories.assigneeDtos(ctx, [row]))[0];
    }

    private async one(ctx: RequestContext, id: number | string): Promise<StaffPositionDto> {
        const found = await this.read.byId(ctx, Number(id));
        if (!found) throw new Error('The position is not visible');
        return found;
    }
}
