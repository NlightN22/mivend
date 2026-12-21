import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import {
    applyCounterpartyFilterParameter,
    assertCreditListAccess,
    Counterparty,
    CounterpartyService,
} from '@mivend/plugin-counterparty';
import { PartnerScopeService } from '@mivend/plugin-partners';
import { clampSkip, clampTake, partnerOwnerSql } from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import { todayIso } from './date-rules';
import type { Territory } from './entities/territory.entity';
import {
    assertFillMatchesPreview,
    assertFillNotEmpty,
    assertFillWithinLocked,
    FILL_CEILING,
} from './fill-rules';
import { conflictReasonSql, productConflictSql } from './product/fill-conflict-sql';
import { TerritoryRefusalError } from './territory-errors';
import { withPartnerAndChannelLocks } from './partner-territory/partner-write-lock';
import { PartnerTerritoryMemberService } from './partner-territory/partner-territory-member.service';
import { TerritoryScopeService } from './territory-scope.service';
import type {
    TerritoryFillConflictDto,
    TerritoryFillCriteria,
    TerritoryFillPreviewDto,
} from './types';

// Primary: taken by any primary territory of the channel. Product: taken only by this territory.
const TAKEN_SQL = `EXISTS (SELECT 1 FROM "partner_territory_member" "tm" WHERE "tm"."partnerId" = fp.id
    AND "tm"."channelId" = :fillChannel AND ("tm"."kind" = 'primary' AND :fillProduct = false
        OR "tm"."territoryId" = :fillTerritory AND :fillProduct = true)
    AND ("tm"."validTo" IS NULL OR "tm"."validTo" > :fillToday))`;

const CONFLICT_SQL = productConflictSql('fp.id');

// Fills a territory with the partners of the customers the standard counterparty filters match; the preview and the confirm share one query.
@Injectable()
export class TerritoryFillService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly counterparties: CounterpartyService,
        private readonly partnerScopes: PartnerScopeService,
        private readonly members: PartnerTerritoryMemberService,
    ) {}

    async preview(
        ctx: RequestContext,
        territoryId: number,
        criteria: TerritoryFillCriteria | null | undefined,
        page: { take?: number | null; skip?: number | null },
    ): Promise<TerritoryFillPreviewDto> {
        const territory = await this.scopes.loadWritable(ctx, territoryId);
        const qb = await this.matching(ctx, criteria, territory);
        const totalMatching = await this.countPartners(qb);
        const freeCount = await this.countPartners(qb.clone().andWhere(`NOT ${TAKEN_SQL}`));
        const day = this.members.today();
        const selection = await this.addable(qb, territory, day);
        const isProduct = territory.type === 'product';
        const take = clampTake(page.take ?? undefined);
        const rows =
            take === 0
                ? []
                : await qb
                      .clone()
                      .select(['fp.id AS "id"', 'fp.number AS "number"', 'fp.name AS "name"'])
                      .addSelect(TAKEN_SQL, 'taken')
                      .addSelect(
                          isProduct ? `NOT ${TAKEN_SQL} AND ${CONFLICT_SQL}` : 'false',
                          'conflict',
                      )
                      .groupBy('fp.id')
                      .orderBy('fp.name', 'ASC')
                      .addOrderBy('fp.id', 'ASC')
                      .offset(clampSkip(page.skip ?? undefined))
                      .limit(take)
                      .getRawMany<{
                          id: number;
                          number: string;
                          name: string;
                          taken: boolean;
                          conflict: boolean;
                      }>();
        const conflictCount = freeCount - selection.total;
        return {
            effectiveDate: day,
            totalMatching,
            addableCount: selection.total,
            fillCeiling: FILL_CEILING,
            takenCount: totalMatching - freeCount,
            conflictCount,
            conflicts: conflictCount > 0 && take > 0 ? await this.skipped(qb, take) : [],
            items: rows.map(row => ({
                id: String(row.id),
                number: row.number,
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
        // The partners are read once before any lock to know whose locks to take, then again under the locks.
        const probe = await this.addable(
            await this.matching(ctx, criteria, territory),
            territory,
            this.members.today(),
        );
        const locked = new Set(probe.ids);
        return withPartnerAndChannelLocks(
            this.connection,
            ctx,
            probe.ids,
            territory.channelId,
            async txCtx => {
                const qb = await this.matching(txCtx, criteria, territory);
                const day = this.members.today();
                const found = await this.addable(qb, territory, day);
                assertFillMatchesPreview(expectedCount, found.total);
                assertFillWithinLocked(found.ids, locked);
                return this.addAll(txCtx, territory, found.ids, day);
            },
        );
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
            .select('fp.id', 'id')
            .addSelect('COUNT(*) OVER()', 'total')
            .groupBy('fp.id')
            .orderBy('fp.id', 'ASC')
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
            .select(['fp.id AS "id"', 'fp.name AS "name"'])
            .groupBy('fp.id');
        for (const [alias, sql] of Object.entries(conflictReasonSql('fp.id'))) {
            page.addSelect(sql, alias);
        }
        const rows = await page
            .orderBy('fp.name', 'ASC')
            .addOrderBy('fp.id', 'ASC')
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
            return await this.members.addAllLocked(txCtx, territory, ids, validFrom);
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
        const qb = await this.counterparties.visibleFilteredQb(
            ctx,
            {
                search: criteria?.search ?? undefined,
                readiness: criteria?.readiness ?? undefined,
                myTeam: criteria?.myTeam ?? undefined,
            },
            true,
        );
        applyCounterpartyFilterParameter(qb, criteria?.filter ?? undefined);
        const scope = await this.partnerScopes.resolve(ctx, true);
        qb.innerJoin(
            'partner_counterparty',
            'fpl',
            'fpl."counterpartyId" = c.id AND fpl."validTo" IS NULL',
        ).innerJoin(
            'partner',
            'fp',
            `fp.id = fpl."partnerId" AND fp.status = 'active' AND fp."retiredIntoPartnerId" IS NULL
             AND (:fillAllPartners = true OR ${partnerOwnerSql('"fp"."id"')} = ANY(:fillPartnerOwners))`,
        );
        return qb.andWhere('c.isActive = true').setParameters({
            fillAllPartners: scope.all,
            fillPartnerOwners: scope.administratorIds,
            fillChannel: territory.channelId,
            fillTerritory: Number(territory.id),
            fillProduct: territory.type === 'product',
            fillToday: todayIso(),
        }) as SelectQueryBuilder<Counterparty>;
    }

    private async countPartners(qb: SelectQueryBuilder<Counterparty>): Promise<number> {
        const row = await qb
            .clone()
            .select('COUNT(DISTINCT fp.id)', 'n')
            .orderBy()
            .getRawOne<{ n: string }>();
        return Number(row?.n ?? 0);
    }
}
