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
import { todayIso } from '../sales-plan-territory.service';
import { CUSTOMER_LIST, TERRITORY_LIST } from './plan-coverage-list-query';
import {
    coverageCtes,
    customerRows,
    summaryRow,
    TODAY,
    TYPE,
    territoryRows,
} from './plan-coverage-sql';
import type {
    OutsidePlanCustomerDto,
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
            .getRawOne<PlanCoverageSummaryDto>();
        return row as PlanCoverageSummaryDto;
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

    async customers(
        ctx: RequestContext,
        type: string,
        args: PlanCoverageListArgs,
    ): Promise<PlanCoveragePage<OutsidePlanCustomerDto>> {
        const base = await this.base(ctx, coverageType(type));
        const page = await this.page<OutsidePlanCustomerDto>(
            this.from(ctx, base, customerRows()),
            CUSTOMER_LIST,
            ['u."counterpartyName"', 'u."counterpartyErpId"'],
            args,
        );
        return {
            totalItems: page.totalItems,
            items: page.items.map(row => ({
                territoryId: String(row.territoryId),
                territoryName: row.territoryName,
                channelId: String(row.channelId),
                channelName: row.channelName,
                counterpartyId: String(row.counterpartyId),
                counterpartyName: row.counterpartyName,
                since: row.since,
                outsidePairs: row.outsidePairs,
            })),
        };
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
        const count = await qb
            .clone()
            .select('count(*)::int', 'total')
            .getRawOne<{ total: number }>();
        const totalItems = count?.total ?? 0;
        const take = clampTake(args.take ?? undefined);
        if (take === 0) return { items: [], totalItems };
        qb.select('u.*');
        applyListSort(config, qb, args.sort ?? undefined);
        const items = await qb
            .offset(clampSkip(args.skip ?? undefined))
            .limit(take)
            .getRawMany<T>();
        return { items, totalItems };
    }
}
