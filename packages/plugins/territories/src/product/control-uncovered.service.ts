import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded, type ListFilter, type ListSort } from 'shared';

import { todayIso } from '../date-rules';
import { SalesChannel } from '../entities/sales-channel.entity';
import { likeTerm } from '../sales-channel-rules';
import { TerritoryScopeService } from '../territory-scope.service';
import {
    draftRangeCte,
    newScope,
    storedRangeCte,
    uncoveredCtes,
    type UncoveredScope,
} from './control-uncovered-sql';
import {
    applyUncoveredFilter,
    applyUncoveredSort,
    customersSql,
    TEAM,
    TODAY,
} from './control-uncovered-list-query';
import { MAX_EFFECTIVE_PRODUCTS } from './product-limits';
import { NAME_SQL, normalizePaging } from './product-list-sql';
import type { ProductListItemDto } from './product-list-preview.service';
import { effectiveRangeCte, finalRangeCte, CONTROL_RANGE, SqlParams } from './product-rule-sql';
import type { ProductRuleRow } from './product-rule-types';

export interface ControlSummaryDto {
    controlledProducts: number;
    controlledCustomers: number;
    uncoveredPairs: number;
    customersWithUncovered: number;
}

export interface UncoveredCustomerDto {
    counterpartyId: string;
    counterpartyName: string;
    channelId: string;
    channelName: string;
    uncoveredProducts: number;
}

export interface UncoveredListArgs {
    search?: string | null;
    skip?: number | null;
    take?: number | null;
    filter?: ListFilter | null;
    sort?: ListSort | null;
}

// Uncovered pairs of the controlled ranges: counted in Postgres, listed one bounded page at a time, never enumerated.
@Injectable()
export class ControlUncoveredService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
    ) {}

    // null: the caller sees no customer at all; otherwise the ERP ids of the team, or null inside for everyone.
    private async team(ctx: RequestContext): Promise<{ none: boolean; ids: string[] | null }> {
        const scope = await this.scopes.resolve(ctx);
        if (scope.kind === 'all') return { none: false, ids: null };
        const ids = scope.kind === 'team' ? (scope.teamErpIds ?? []) : [];
        return { none: ids.length === 0, ids };
    }

    async summary(ctx: RequestContext): Promise<ControlSummaryDto> {
        const team = await this.team(ctx);
        const empty = {
            controlledProducts: 0,
            controlledCustomers: 0,
            uncoveredPairs: 0,
            customersWithUncovered: 0,
        };
        if (team.none) return empty;
        const params = new SqlParams();
        const scope = newScope(params, todayIso(), team.ids, null);
        const [row] = await ctxQueryBounded<ControlSummaryDto>(
            this.connection,
            ctx,
            `WITH ${storedRangeCte(scope.todayRef, null)}, ${uncoveredCtes(scope)}
             SELECT (SELECT count(DISTINCT "productId") FROM rng)::float8 AS "controlledProducts",
                    (SELECT count(*) FROM unc)::float8 AS "controlledCustomers",
                    COALESCE((SELECT sum(uncovered) FROM unc), 0)::float8 AS "uncoveredPairs",
                    (SELECT count(*) FROM unc WHERE uncovered > 0)::float8 AS "customersWithUncovered"`,
            params.values,
            1,
        );
        return row;
    }

    async customers(
        ctx: RequestContext,
        args: UncoveredListArgs,
    ): Promise<{ items: UncoveredCustomerDto[]; totalItems: number }> {
        const team = await this.team(ctx);
        if (team.none) return { items: [], totalItems: 0 };
        const paging = normalizePaging(args);
        const qb = this.connection
            .getRepository(ctx, SalesChannel)
            .manager.createQueryBuilder()
            .select('u."counterpartyId"', 'counterpartyId')
            .addSelect('u.name', 'counterpartyName')
            .addSelect('u."channelId"', 'channelId')
            .addSelect('u."channelName"', 'channelName')
            .addSelect('u.uncovered', 'uncoveredProducts')
            .from(`(${customersSql()})`, 'u')
            .where('u.uncovered > 0')
            .setParameters({ [TODAY]: todayIso(), [TEAM]: team.ids });
        if (paging.search) {
            qb.andWhere(`u.name ILIKE :ucSearch ESCAPE '\\'`, {
                ucSearch: likeTerm(paging.search),
            });
        }
        applyUncoveredFilter(qb, args.filter ?? undefined);
        const count = await qb
            .clone()
            .select('count(*)::int', 'total')
            .getRawOne<{ total: number }>();
        applyUncoveredSort(qb, args.sort ?? undefined);
        const rows = await qb.offset(paging.skip).limit(paging.take).getRawMany<{
            counterpartyId: number;
            counterpartyName: string;
            channelId: number;
            channelName: string;
            uncoveredProducts: number;
        }>();
        return {
            items: rows.map(row => ({
                ...row,
                counterpartyId: String(row.counterpartyId),
                channelId: String(row.channelId),
            })),
            totalItems: count?.total ?? 0,
        };
    }

    // The products of one controlled customer that no product territory of the channel serves today.
    async products(
        ctx: RequestContext,
        args: {
            counterpartyId: number;
            channelId: number;
            search?: string | null;
            skip?: number | null;
            take?: number | null;
        },
    ): Promise<{ items: ProductListItemDto[]; totalItems: number }> {
        const team = await this.team(ctx);
        if (team.none) throw new EntityNotFoundError('Counterparty', args.counterpartyId);
        const paging = normalizePaging(args);
        const params = new SqlParams();
        const scope = newScope(params, todayIso(), team.ids, args.channelId, args.counterpartyId);
        const base = `SELECT p.id::text AS id, COALESCE(${NAME_SQL}, '') AS name,
                p."customFieldsExternalid" AS code, m."name" AS "brandName"
            FROM rng JOIN unc ON unc."channelId" = rng."channelId" AND unc.uncovered > 0
            JOIN product p ON p.id = rng."productId"
            LEFT JOIN manufacturer m ON m.id = p."customFieldsManufacturerid"
            WHERE NOT EXISTS (SELECT 1 FROM territory_counterparty_product s
                WHERE s."counterpartyId" = unc."counterpartyId" AND s."channelId" = rng."channelId"
                  AND s."productId" = rng."productId" AND s."validFrom" <= ${scope.todayRef}::date
                  AND (s."validTo" IS NULL OR s."validTo" > ${scope.todayRef}::date))`;
        const term = paging.search ? params.add(paging.search.toLowerCase()) : null;
        const where = term
            ? `WHERE strpos(lower(s.name), ${term}) > 0 OR strpos(lower(COALESCE(s.code, '')), ${term}) > 0`
            : '';
        const countParams = params.values.length;
        const skip = params.add(paging.skip);
        const take = params.add(paging.take);
        const head = `WITH ${storedRangeCte(scope.todayRef, scope.channelRef)}, ${uncoveredCtes(scope)}`;
        const items = await ctxQuery<ProductListItemDto[]>(
            this.connection,
            ctx,
            `${head} SELECT s.* FROM (${base}) s ${where} ORDER BY s.name, s.id OFFSET ${skip} LIMIT ${take}`,
            params.values,
        );
        const [count] = await ctxQuery<Array<{ total: number }>>(
            this.connection,
            ctx,
            `${head} SELECT count(*)::int AS total FROM (SELECT 1 FROM (${base}) s ${where} LIMIT ${MAX_EFFECTIVE_PRODUCTS + 1}) c`,
            params.values.slice(0, countParams),
        );
        return { items, totalItems: count?.total ?? 0 };
    }

    // Uncovered pairs a draft rule set would give today in one channel, over the caller's visible customers.
    async draftPairs(
        ctx: RequestContext,
        channelId: number,
        rules: readonly ProductRuleRow[],
        day: string,
    ): Promise<number> {
        const team = await this.team(ctx);
        if (team.none) return 0;
        const params = new SqlParams();
        const rangeSql = effectiveRangeCte(rules, day, params);
        const channelRef = params.add(channelId);
        const dayRef = params.add(day);
        const scope: UncoveredScope = newScope(params, todayIso(), team.ids, channelId);
        const [row] = await ctxQueryBounded<{ pairs: number }>(
            this.connection,
            ctx,
            `WITH ${rangeSql}, ${finalRangeCte(channelRef, dayRef, CONTROL_RANGE)},
                  ${draftRangeCte(scope.todayRef, channelRef)}, ${uncoveredCtes(scope)}
             SELECT COALESCE(sum(uncovered), 0)::float8 AS pairs FROM unc`,
            params.values,
            1,
        );
        return row.pairs;
    }
}
