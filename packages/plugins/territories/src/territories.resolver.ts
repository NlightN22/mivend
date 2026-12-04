import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, ID, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import type { ChangeJournalFilter, ChangeJournalPage } from '@mivend/plugin-change-journal';

import type { AssigneeCandidate } from './administrator-directory';
import { entityId } from './entity-id';
import { TerritoryCoverageService } from './territory-coverage.service';
import { TerritoryFillService } from './territory-fill.service';
import { TerritoryJournalService } from './territory-journal.service';
import { TerritoryLifecycleService } from './territory-lifecycle.service';
import { TerritoryPeopleService, type TerritoryFilterPeople } from './territory-people.service';
import { TerritoryMemberService } from './territory-member.service';
import { TerritoryReadService } from './territory-read.service';
import { TerritoryWriteService } from './territory-write.service';
import type {
    CreateTerritoryInput,
    TerritoryAssigneeDto,
    TerritoryDto,
    TerritoryFillCriteria,
    TerritoryFillPreviewDto,
    TerritoryListOptions,
    TerritoryMemberDto,
    TerritoryMemberListOptions,
    UnassignedListOptions,
} from './types';

const READ = CustomPermission.ReadTerritories.Permission;
const EDIT = CustomPermission.EditTerritories.Permission;

const toMemberRef = (row: {
    id: ID;
    uuid: string;
    territoryId: number;
    counterpartyId: number;
    validFrom: string;
    validTo: string | null;
}): TerritoryMemberDto => ({
    id: String(row.id),
    uuid: row.uuid,
    territoryId: String(row.territoryId),
    counterpartyId: String(row.counterpartyId),
    counterpartyErpId: '',
    counterpartyName: '',
    validFrom: row.validFrom,
    validTo: row.validTo,
});

@Resolver()
export class TerritoriesResolver {
    constructor(
        private readonly read: TerritoryReadService,
        private readonly write: TerritoryWriteService,
        private readonly members: TerritoryMemberService,
        private readonly fill: TerritoryFillService,
        private readonly coverage: TerritoryCoverageService,
        private readonly journal: TerritoryJournalService,
        private readonly lifecycle: TerritoryLifecycleService,
        private readonly people: TerritoryPeopleService,
    ) {}

    @Query()
    @Allow(READ)
    territories(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: TerritoryListOptions },
    ): Promise<{ items: TerritoryDto[]; totalItems: number }> {
        return this.read.list(ctx, args.options);
    }

    @Query()
    @Allow(READ)
    territory(@Ctx() ctx: RequestContext, @Args() args: { id: ID }): Promise<TerritoryDto | null> {
        return this.read.get(ctx, entityId(args.id));
    }

    @Query()
    @Allow(READ)
    territoryFilterPeople(@Ctx() ctx: RequestContext): Promise<TerritoryFilterPeople> {
        return this.people.filterPeople(ctx);
    }

    @Query()
    @Allow(READ)
    territoryMembers(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID; options?: TerritoryMemberListOptions },
    ): Promise<{ items: TerritoryMemberDto[]; totalItems: number }> {
        return this.read.members(ctx, entityId(args.territoryId), args.options);
    }

    @Query()
    @Allow(READ)
    territoryAssignees(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID },
    ): Promise<TerritoryAssigneeDto[]> {
        return this.read.assignees(ctx, entityId(args.territoryId));
    }

    @Query()
    @Allow(EDIT)
    territoryAssigneeCandidates(@Ctx() ctx: RequestContext): Promise<AssigneeCandidate[]> {
        return this.write.assigneeCandidates(ctx);
    }

    @Query()
    @Allow(EDIT)
    territoryHeadCandidates(@Ctx() ctx: RequestContext): Promise<AssigneeCandidate[]> {
        return this.write.headCandidates(ctx);
    }

    @Query()
    @Allow(CustomPermission.ReadChangeJournal.Permission)
    territoryJournal(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            territoryId: ID;
            filter?: ChangeJournalFilter | null;
            skip?: number | null;
            take?: number | null;
        },
    ): Promise<ChangeJournalPage> {
        if (!ctx.userHasPermissions([READ])) throw new ForbiddenError();
        return this.journal.entries(ctx, entityId(args.territoryId), args, args.filter);
    }

    @Query()
    @Allow(EDIT)
    previewTerritoryFill(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            territoryId: ID;
            criteria?: TerritoryFillCriteria;
            take?: number;
            skip?: number;
        },
    ): Promise<TerritoryFillPreviewDto> {
        return this.fill.preview(ctx, entityId(args.territoryId), args.criteria, args);
    }

    @Query()
    @Allow(EDIT)
    territoryNextEffectiveDate(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID; counterpartyIds?: ID[] },
    ): Promise<string> {
        return this.members.nextEffectiveDate(
            ctx,
            entityId(args.territoryId),
            args.counterpartyIds?.map(Number) ?? null,
        );
    }

    @Query()
    @Allow(READ)
    territoryCoverage(@Ctx() ctx: RequestContext): ReturnType<TerritoryCoverageService['cards']> {
        return this.coverage.cards(ctx);
    }

    @Query()
    @Allow(READ)
    counterpartiesWithoutTerritory(
        @Ctx() ctx: RequestContext,
        @Args() args: { channelId: ID; options?: UnassignedListOptions },
    ): ReturnType<TerritoryCoverageService['withoutTerritory']> {
        return this.coverage.withoutTerritory(ctx, entityId(args.channelId), args.options);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async createTerritory(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: CreateTerritoryInput },
    ): Promise<TerritoryDto | null> {
        const created = await this.write.create(ctx, args.input);
        return this.read.get(ctx, Number(created.id));
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async addTerritoryMembers(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID; counterpartyIds: ID[] },
    ): Promise<TerritoryMemberDto[]> {
        const rows = await this.members.add(
            ctx,
            entityId(args.territoryId),
            args.counterpartyIds.map(Number),
        );
        return rows.map(toMemberRef);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    fillTerritoryFromFilters(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            territoryId: ID;
            criteria?: TerritoryFillCriteria;
            expectedCount: number;
        },
    ): Promise<number> {
        return this.fill.confirm(
            ctx,
            entityId(args.territoryId),
            args.criteria,
            args.expectedCount,
        );
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async closeTerritoryMembers(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID; counterpartyIds: ID[] },
    ): Promise<TerritoryMemberDto[]> {
        const rows = await this.members.close(
            ctx,
            entityId(args.territoryId),
            args.counterpartyIds.map(Number),
        );
        return rows.map(toMemberRef);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async renameTerritory(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID; name: string },
    ): Promise<TerritoryDto | null> {
        await this.lifecycle.rename(ctx, entityId(args.territoryId), args.name);
        return this.read.get(ctx, entityId(args.territoryId));
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async closeTerritory(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID },
    ): Promise<TerritoryDto | null> {
        await this.lifecycle.close(ctx, entityId(args.territoryId));
        return this.read.get(ctx, entityId(args.territoryId));
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    deleteTerritory(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID },
    ): Promise<boolean> {
        return this.lifecycle.remove(ctx, entityId(args.territoryId));
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async setTerritoryHead(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID; administratorId: ID },
    ): Promise<TerritoryDto | null> {
        await this.write.setHead(ctx, entityId(args.territoryId), String(args.administratorId));
        return this.read.get(ctx, entityId(args.territoryId));
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async setTerritoryAssignee(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID; administratorId: ID },
    ): Promise<TerritoryAssigneeDto> {
        const row = await this.write.setAssignee(
            ctx,
            entityId(args.territoryId),
            String(args.administratorId),
        );
        return (await this.read.assigneeDtos(ctx, [row]))[0];
    }
}
