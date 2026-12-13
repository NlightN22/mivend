import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import {
    TERRITORY_TYPES,
    TerritoryScopeService,
    visibilityClause,
    type TerritoryType,
} from '@mivend/plugin-territories';
import {
    applyListFilter,
    applyListSort,
    clampSkip,
    clampTake,
    likeTerm,
    type ListQueryConfig,
} from 'shared';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

import { SalesPlan } from '../entities/sales-plan.entity';
import { SalesPlanPartnerAccessService } from '../sales-plan-partner-access.service';
import { todayIso } from '@mivend/plugin-territories';
import { PARTNER_LIST, TERRITORY_LIST } from './plan-coverage-list-query';
import { countRows, pageWithTotal } from './plan-coverage-page';
import {
    coverageCtes,
    partnerRows,
    summaryRow,
    TODAY,
    TYPE,
    territoryRows,
} from './plan-coverage-sql';
import type {
    OutsidePlanPartnerDto,
    PlanCoverageListArgs,
    PlanCoveragePage,
    PlanCoverageSummaryDto,
    PlanCoverageTerritoryDto,
} from './plan-coverage.types';

export interface CoverageBase {
    ctes: string;
    params: Record<string, unknown>;
}

export const coverageType = (value: string): TerritoryType => {
    const found = TERRITORY_TYPES.find(type => type === value);
    if (!found) throw new UserInputError(`Unknown territory type "${value}"`);
    return found;
};

// What is outside the approved plans of today, over the territories the caller sees by the reporting hierarchy.
@Injectable()
export class PlanCoverageService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly partnerAccess: SalesPlanPartnerAccessService,
    ) {}

    async base(ctx: RequestContext, type: TerritoryType): Promise<CoverageBase> {
        const today = todayIso();
        const visibility = visibilityClause(await this.scopes.resolve(ctx), today);
        return {
            ctes: coverageCtes(type, visibility?.sql ?? null),
            params: { ...visibility?.params, [TODAY]: today, [TYPE]: type },
        };
    }

    async summary(ctx: RequestContext, type: string): Promise<PlanCoverageSummaryDto> {
        const base = await this.base(ctx, coverageType(type));
        const row = await this.from(ctx, base, summaryRow())
            .select('u.*')
            .getRawOne<Omit<PlanCoverageSummaryDto, 'hiddenPartners'>>();
        return { ...(row as PlanCoverageSummaryDto), hiddenPartners: await this.hidden(ctx, base) };
    }

    async territories(
        ctx: RequestContext,
        type: string,
        args: PlanCoverageListArgs,
    ): Promise<PlanCoveragePage<PlanCoverageTerritoryDto>> {
        const base = await this.base(ctx, coverageType(type));
        const page = await this.page<PlanCoverageTerritoryDto & { territoryId: number }>(
            this.from(ctx, base, territoryRows()),
            TERRITORY_LIST,
            ['u."territoryName"'],
            args,
        );
        return {
            totalItems: page.totalItems,
            items: page.items.map(row => ({
                ...row,
                territoryId: String(row.territoryId),
                channelId: String(row.channelId),
            })),
        };
    }

    async partners(
        ctx: RequestContext,
        type: string,
        args: PlanCoverageListArgs,
    ): Promise<PlanCoveragePage<OutsidePlanPartnerDto>> {
        const base = await this.base(ctx, coverageType(type));
        const visible = await this.partnerAccess.visibleSql(ctx, 'p');
        const scoped = { ...base, params: { ...base.params, ...visible?.params } };
        const page = await this.page<OutsidePlanPartnerDto>(
            this.from(ctx, scoped, partnerRows(visible?.sql ?? null)),
            PARTNER_LIST,
            ['u."partnerName"', 'u."partnerNumber"'],
            args,
        );
        return {
            totalItems: page.totalItems,
            hiddenPartners: await this.hidden(ctx, base),
            items: page.items.map(row => ({
                territoryId: String(row.territoryId),
                territoryName: row.territoryName,
                channelId: String(row.channelId),
                channelName: row.channelName,
                partnerId: row.partnerId === null ? null : String(row.partnerId),
                partnerName: row.partnerName,
                partnerNumber: row.partnerNumber,
                since: row.since,
                outsidePairs: row.outsidePairs,
            })),
        };
    }

    // Partners outside the plan the caller may not read by name: counted, never dropped.
    private async hidden(ctx: RequestContext, base: CoverageBase): Promise<number> {
        const visible = await this.partnerAccess.visibleSql(ctx, 'p');
        if (!visible) return 0;
        const rows = this.from(
            ctx,
            { ...base, params: { ...base.params, ...visible.params } },
            partnerRows(visible.sql),
        );
        const found = await rows
            .select('count(DISTINCT u."rowKey")::int', 'hidden')
            .where('u."partnerName" IS NULL')
            .getRawOne<{ hidden: number }>();
        return found?.hidden ?? 0;
    }

    // A derived table over the coverage CTEs, so the shared list filter engine works on its columns.
    private from(
        ctx: RequestContext,
        base: CoverageBase,
        rows: string,
    ): SelectQueryBuilder<ObjectLiteral> {
        return this.connection
            .getRepository(ctx, SalesPlan)
            .manager.createQueryBuilder()
            .from(`(WITH ${base.ctes} ${rows})`, 'u')
            .setParameters(base.params);
    }

    private async page<T>(
        qb: SelectQueryBuilder<ObjectLiteral>,
        config: ListQueryConfig,
        searched: string[],
        args: PlanCoverageListArgs,
    ): Promise<PlanCoveragePage<T>> {
        const term = args.search?.trim();
        if (term) {
            const clause = searched.map(column => `${column} ILIKE :pcSearch`).join(' OR ');
            qb.andWhere(`(${clause})`, { pcSearch: likeTerm(term) });
        }
        applyListFilter(config, qb, args.filter ?? undefined);
        const take = clampTake(args.take ?? undefined);
        if (take === 0) return { items: [], totalItems: await countRows(qb) };
        qb.select('u.*');
        applyListSort(config, qb, args.sort ?? undefined);
        return pageWithTotal<T>(qb, clampSkip(args.skip ?? undefined), take);
    }
}
