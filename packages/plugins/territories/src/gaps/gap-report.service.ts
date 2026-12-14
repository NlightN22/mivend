import { Injectable } from '@nestjs/common';
import { PartnerScopeService } from '@mivend/plugin-partners';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { normalizePaging, partnerOwnerSql, type ListFilter, type ListSort } from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import { todayIso } from '../date-rules';
import { Territory } from '../entities/territory.entity';
import { visibilityClause } from '../scope-rules';
import { TerritoryScopeService } from '../territory-scope.service';
import {
    applyFilter,
    applySort,
    GAP_CONFIG,
    OVERLAP_CONFIG,
    overlapsSql,
    partnerGapsSql,
    TODAY,
} from './gap-report-sql';

export interface ListArgs {
    skip?: number | null;
    take?: number | null;
    filter?: ListFilter | null;
    sort?: ListSort | null;
}

export interface PartnerGapDto {
    partnerId: string;
    partnerNumber: string;
    partnerName: string;
    channelId: string;
    channelName: string;
    uncoveredProducts: number;
    inTerritory: boolean;
}

export interface TerritoryOverlapDto {
    territoryId: string;
    territoryName: string;
    otherTerritoryId: string;
    otherTerritoryName: string;
    channelId: string;
    channelName: string;
    partners: number;
    partnerId: string;
    partnerNumber: string;
    partnerName: string;
    products: number;
}

interface Page<T> {
    items: T[];
    totalItems: number;
}

// Both lists are computed in Postgres over today's rows and read one bounded page at a time.
@Injectable()
export class GapReportService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly partnerScopes: PartnerScopeService,
    ) {}

    // A partner shows only inside the caller's partner scope (its owner's reporting chain), never by counterparty.
    private async partnerVisible(
        ctx: RequestContext,
        partnerId: string,
    ): Promise<{ sql: string; params: Record<string, unknown> }> {
        const scope = await this.partnerScopes.resolve(ctx);
        if (scope.all) return { sql: 'TRUE', params: {} };
        if (scope.administratorIds.length === 0) return { sql: 'FALSE', params: {} };
        return {
            sql: `${partnerOwnerSql(partnerId)} IN (:...gapOwners)`,
            params: { gapOwners: scope.administratorIds },
        };
    }

    async partnerGaps(ctx: RequestContext, args: ListArgs): Promise<Page<PartnerGapDto>> {
        const visible = await this.partnerVisible(ctx, 'u."partnerId"');
        const qb = this.base(ctx, partnerGapsSql()).setParameters({ [TODAY]: todayIso() });
        qb.where('(u.uncovered > 0 OR u."inTerritory" = false)').andWhere(
            visible.sql,
            visible.params,
        );
        applyFilter(GAP_CONFIG, qb, args.filter ?? undefined);
        const rows = await this.page<Record<string, unknown>>(qb, GAP_CONFIG, args);
        return {
            totalItems: rows.total,
            items: rows.items.map(r => ({
                partnerId: String(r.partnerId),
                partnerNumber: String(r.partnerNumber),
                partnerName: String(r.partnerName),
                channelId: String(r.channelId),
                channelName: String(r.channelName),
                uncoveredProducts: Number(r.uncovered),
                inTerritory: r.inTerritory === true,
            })),
        };
    }

    async overlaps(ctx: RequestContext, args: ListArgs): Promise<Page<TerritoryOverlapDto>> {
        const scope = await this.scopes.resolve(ctx);
        const visible = await this.partnerVisible(ctx, 'a."partnerId"');
        const qb = this.base(ctx, overlapsSql(visible.sql)).setParameters({
            [TODAY]: todayIso(),
            ...visible.params,
        });
        qb.where('u.products > 0');
        const visibility = visibilityClause(scope, todayIso());
        if (visibility) {
            const visible = `(SELECT "t"."id" FROM "territory" "t" WHERE ${visibility.sql})`;
            qb.andWhere(
                `(u."territoryId" IN ${visible} OR u."otherTerritoryId" IN ${visible})`,
                visibility.params,
            );
        }
        applyFilter(OVERLAP_CONFIG, qb, args.filter ?? undefined);
        const rows = await this.page<Record<string, unknown>>(qb, OVERLAP_CONFIG, args);
        return {
            totalItems: rows.total,
            items: rows.items.map(r => ({
                territoryId: String(r.territoryId),
                territoryName: String(r.territoryName),
                otherTerritoryId: String(r.otherTerritoryId),
                otherTerritoryName: String(r.otherTerritoryName),
                channelId: String(r.channelId),
                channelName: String(r.channelName),
                partners: Number(r.partners),
                partnerId: String(r.partnerId),
                partnerNumber: String(r.partnerNumber),
                partnerName: String(r.partnerName),
                products: Number(r.products),
            })),
        };
    }

    private base(ctx: RequestContext, sql: string): SelectQueryBuilder<object> {
        return this.connection
            .getRepository(ctx, Territory)
            .manager.createQueryBuilder()
            .select('u.*')
            .from(`(${sql})`, 'u');
    }

    private async page<T>(
        qb: SelectQueryBuilder<object>,
        config: typeof GAP_CONFIG,
        args: ListArgs,
    ): Promise<{ items: T[]; total: number }> {
        const paging = normalizePaging(args);
        const count = await qb
            .clone()
            .select('count(*)::int', 'total')
            .getRawOne<{ total: number }>();
        applySort(config, qb, args.sort ?? undefined);
        const items = await qb.offset(paging.skip).limit(paging.take).getRawMany<T>();
        return { items, total: count?.total ?? 0 };
    }
}
