import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import {
    applyCounterpartyFilterParameter,
    assertCreditListAccess,
    Counterparty,
    CounterpartyService,
} from '@mivend/plugin-counterparty';
import { clampSkip, clampTake, withAggregateLock } from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import { todayIso } from './date-rules';
import type { Territory } from './entities/territory.entity';
import { assertFillMatchesPreview, assertFillNotEmpty, FILL_CEILING } from './fill-rules';
import { TerritoryRefusalError } from './territory-errors';
import { channelLockKey, TerritoryMemberService } from './territory-member.service';
import { TerritoryScopeService } from './territory-scope.service';
import type { TerritoryFillCriteria, TerritoryFillPreviewDto } from './types';

// Primary: taken by any primary territory of the channel. Product: taken only by this territory.
const TAKEN_SQL = `EXISTS (SELECT 1 FROM "territory_member" "tm" WHERE "tm"."counterpartyId" = c.id
    AND "tm"."channelId" = :fillChannel AND ("tm"."kind" = 'primary' AND :fillProduct = false
        OR "tm"."territoryId" = :fillTerritory AND :fillProduct = true)
    AND ("tm"."validTo" IS NULL OR "tm"."validTo" > :fillToday))`;

// Fills a territory from the standard counterparty filters; the preview and the confirm share one query.
@Injectable()
export class TerritoryFillService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly counterparties: CounterpartyService,
        private readonly members: TerritoryMemberService,
    ) {}

    async preview(
        ctx: RequestContext,
        territoryId: number,
        criteria: TerritoryFillCriteria | null | undefined,
        page: { take?: number | null; skip?: number | null },
    ): Promise<TerritoryFillPreviewDto> {
        const territory = await this.scopes.loadWritable(ctx, territoryId);
        const qb = await this.matching(ctx, criteria, territory);
        const totalMatching = await qb.clone().getCount();
        const addableCount = await qb.clone().andWhere(`NOT ${TAKEN_SQL}`).getCount();
        const take = clampTake(page.take ?? undefined);
        const rows =
            take === 0
                ? []
                : await qb
                      .select(['c.id AS "id"', 'c."erpId" AS "erpId"', 'c."shortName" AS "name"'])
                      .addSelect(TAKEN_SQL, 'taken')
                      .orderBy('c."shortName"', 'ASC')
                      .addOrderBy('c.id', 'ASC')
                      .offset(clampSkip(page.skip ?? undefined))
                      .limit(take)
                      .getRawMany<{ id: number; erpId: string; name: string; taken: boolean }>();
        const effectiveDate = await this.members.startDay(
            ctx,
            territory,
            territory.type === 'product' ? (await this.addable(qb)).ids : [],
        );
        return {
            effectiveDate,
            totalMatching,
            addableCount,
            fillCeiling: FILL_CEILING,
            takenCount: totalMatching - addableCount,
            items: rows.map(row => ({
                id: String(row.id),
                erpId: row.erpId,
                name: row.name,
                takenInChannel: row.taken,
            })),
        };
    }

    async confirm(
        ctx: RequestContext,
        territoryId: number,
        criteria: TerritoryFillCriteria | null | undefined,
        expectedCount: number,
    ): Promise<number> {
        const territory = await this.scopes.loadWritable(ctx, territoryId);
        assertFillNotEmpty(expectedCount);
        return withAggregateLock(
            this.connection,
            ctx,
            channelLockKey(territory.channelId),
            async txCtx => {
                const found = await this.addable(await this.matching(txCtx, criteria, territory));
                assertFillMatchesPreview(expectedCount, found.total);
                const day = await this.members.startDay(txCtx, territory, found.ids);
                return this.addAll(txCtx, territory, found.ids, day);
            },
        );
    }

    // The first addable ids up to the ceiling, counted by the same statement so the guard covers the whole set.
    private async addable(
        qb: SelectQueryBuilder<Counterparty>,
    ): Promise<{ ids: number[]; total: number }> {
        const rows = await qb
            .clone()
            .andWhere(`NOT ${TAKEN_SQL}`)
            .select('c.id', 'id')
            .addSelect('COUNT(*) OVER()', 'total')
            .orderBy('c.id', 'ASC')
            .limit(FILL_CEILING)
            .getRawMany<{ id: number; total: string }>();
        return { ids: rows.map(row => Number(row.id)), total: Number(rows[0]?.total ?? 0) };
    }

    // The visible set is already free and active, so a user error left here is a product overlap or pair limit.
    private async addAll(
        txCtx: RequestContext,
        territory: Territory,
        ids: number[],
        validFrom: string,
    ): Promise<number> {
        try {
            return await this.members.addAllLocked(txCtx, Number(territory.id), ids, validFrom);
        } catch (error) {
            if (territory.type === 'product' && error instanceof UserInputError) {
                throw new TerritoryRefusalError('fillProductRefused', error.message);
            }
            throw error;
        }
    }

    private async matching(
        ctx: RequestContext,
        criteria: TerritoryFillCriteria | null | undefined,
        territory: Territory,
    ): Promise<SelectQueryBuilder<Counterparty>> {
        assertCreditListAccess(ctx, criteria?.filter ?? undefined, undefined);
        const qb = await this.counterparties.visibleFilteredQb(ctx, {
            search: criteria?.search ?? undefined,
            readiness: criteria?.readiness ?? undefined,
        });
        applyCounterpartyFilterParameter(qb, criteria?.filter ?? undefined);
        return qb.andWhere('c.isActive = true').setParameters({
            fillChannel: territory.channelId,
            fillTerritory: Number(territory.id),
            fillProduct: territory.type === 'product',
            fillToday: todayIso(),
        }) as SelectQueryBuilder<Counterparty>;
    }
}
