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
import { conflictReasonSql, productConflictSql } from './product/fill-conflict-sql';
import { TerritoryRefusalError } from './territory-errors';
import { channelLockKey, TerritoryMemberService } from './territory-member.service';
import { TerritoryScopeService } from './territory-scope.service';
import type {
    TerritoryFillConflictDto,
    TerritoryFillCriteria,
    TerritoryFillPreviewDto,
} from './types';

// Primary: taken by any primary territory of the channel. Product: taken only by this territory.
const TAKEN_SQL = `EXISTS (SELECT 1 FROM "territory_member" "tm" WHERE "tm"."counterpartyId" = c.id
    AND "tm"."channelId" = :fillChannel AND ("tm"."kind" = 'primary' AND :fillProduct = false
        OR "tm"."territoryId" = :fillTerritory AND :fillProduct = true)
    AND ("tm"."validTo" IS NULL OR "tm"."validTo" > :fillToday))`;

const CONFLICT_SQL = productConflictSql('c.id');

interface Selection {
    ids: number[];
    total: number;
    day: string;
}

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
        const freeCount = await qb.clone().andWhere(`NOT ${TAKEN_SQL}`).getCount();
        const selection = await this.select(ctx, qb, territory);
        const isProduct = territory.type === 'product';
        const take = clampTake(page.take ?? undefined);
        const rows =
            take === 0
                ? []
                : await qb
                      .clone()
                      .select(['c.id AS "id"', 'c."erpId" AS "erpId"', 'c."shortName" AS "name"'])
                      .addSelect(TAKEN_SQL, 'taken')
                      .addSelect(
                          isProduct ? `NOT ${TAKEN_SQL} AND ${CONFLICT_SQL}` : 'false',
                          'conflict',
                      )
                      .orderBy('c."shortName"', 'ASC')
                      .addOrderBy('c.id', 'ASC')
                      .offset(clampSkip(page.skip ?? undefined))
                      .limit(take)
                      .getRawMany<{
                          id: number;
                          erpId: string;
                          name: string;
                          taken: boolean;
                          conflict: boolean;
                      }>();
        const conflictCount = freeCount - selection.total;
        return {
            effectiveDate: selection.day,
            totalMatching,
            addableCount: selection.total,
            fillCeiling: FILL_CEILING,
            takenCount: totalMatching - freeCount,
            conflictCount,
            conflicts: conflictCount > 0 && take > 0 ? await this.skipped(qb, take) : [],
            items: rows.map(row => ({
                id: String(row.id),
                erpId: row.erpId,
                name: row.name,
                takenInChannel: row.taken,
                productConflict: row.conflict,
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
                const qb = await this.matching(txCtx, criteria, territory);
                const found = await this.select(txCtx, qb, territory);
                assertFillMatchesPreview(expectedCount, found.total);
                return this.addAll(txCtx, territory, found.ids, found.day);
            },
        );
    }

    // The day depends on who is added and the overlaps depend on the day, so it only moves forward until both agree.
    private async select(
        ctx: RequestContext,
        qb: SelectQueryBuilder<Counterparty>,
        territory: Territory,
    ): Promise<Selection> {
        let day = await this.members.startDay(ctx, territory, []);
        for (;;) {
            const found = await this.addable(qb, territory, day);
            const needed = await this.members.startDay(ctx, territory, found.ids);
            if (needed <= day) return { ...found, day };
            day = needed;
        }
    }

    // The first addable ids up to the ceiling, counted by the same statement so the guard covers the whole set.
    private async addable(
        qb: SelectQueryBuilder<Counterparty>,
        territory: Territory,
        day: string,
    ): Promise<{ ids: number[]; total: number }> {
        const free = qb.setParameter('fillDay', day).clone().andWhere(`NOT ${TAKEN_SQL}`);
        if (territory.type === 'product') free.andWhere(`NOT ${CONFLICT_SQL}`);
        const rows = await free
            .select('c.id', 'id')
            .addSelect('COUNT(*) OVER()', 'total')
            .orderBy('c.id', 'ASC')
            .limit(FILL_CEILING)
            .getRawMany<{ id: number; total: string }>();
        return { ids: rows.map(row => Number(row.id)), total: Number(rows[0]?.total ?? 0) };
    }

    private async skipped(
        qb: SelectQueryBuilder<Counterparty>,
        take: number,
    ): Promise<TerritoryFillConflictDto[]> {
        const page = qb
            .clone()
            .andWhere(`NOT ${TAKEN_SQL}`)
            .andWhere(CONFLICT_SQL)
            .select(['c.id AS "id"', 'c."shortName" AS "name"']);
        for (const [alias, sql] of Object.entries(conflictReasonSql('c.id'))) {
            page.addSelect(sql, alias);
        }
        const rows = await page
            .orderBy('c."shortName"', 'ASC')
            .addOrderBy('c.id', 'ASC')
            .limit(take)
            .getRawMany<{
                id: number;
                name: string;
                otherTerritoryName: string;
                otherTerritories: string;
                products: string;
            }>();
        return rows.map(row => ({
            id: String(row.id),
            name: row.name,
            otherTerritoryName: row.otherTerritoryName,
            otherTerritories: Number(row.otherTerritories),
            products: Number(row.products),
        }));
    }

    // Taken, inactive and overlapping ones are left out already, so a user error here is the territory pair limit.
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
