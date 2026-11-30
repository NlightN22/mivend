import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Counterparty } from '@mivend/plugin-counterparty';
import { clampSkip, clampTake, ctxQueryBounded } from 'shared';

import { todayIso } from './date-rules';
import { TerritoryScopeService } from './territory-scope.service';
import type {
    TerritoryCoverageCardDto,
    UnassignedCounterpartyDto,
    UnassignedListOptions,
} from './types';
import {
    applyUnassignedFilter,
    applyUnassignedSort,
    daysWithoutSql,
    unassignedBase,
} from './unassigned-query';

const CARDS_CEILING = 5_000;

// Control views for heads: the department scope of ReadTerritories, never the counterparty visibility scope.
@Injectable()
export class TerritoryCoverageService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
    ) {}

    async cards(ctx: RequestContext): Promise<TerritoryCoverageCardDto[]> {
        const departments = await this.departmentsOf(ctx);
        if (departments !== null && departments.length === 0) return [];
        const rows = await ctxQueryBounded<{
            departmentErpId: string | null;
            departmentName: string | null;
            channelId: number;
            channelName: string;
            total: number;
            withTerritory: number;
        }>(
            this.connection,
            ctx,
            `SELECT c."departmentId" AS "departmentErpId", d."name" AS "departmentName",
                    ch."id" AS "channelId", ch."name" AS "channelName", COUNT(*)::int AS "total",
                    (COUNT(*) FILTER (WHERE o."counterpartyId" IS NOT NULL))::int AS "withTerritory"
             FROM "counterparty" c
             CROSS JOIN "sales_channel" ch
             LEFT JOIN "department" d ON d."erpId" = c."departmentId"
             LEFT JOIN (SELECT DISTINCT "counterpartyId", "channelId" FROM "territory_member"
                        WHERE "validTo" IS NULL OR "validTo" > $1::date) o
               ON o."counterpartyId" = c.id AND o."channelId" = ch.id
             WHERE c."isActive" = true AND ($2::text[] IS NULL OR c."departmentId" = ANY($2))
               AND (ch."active" = true OR EXISTS (SELECT 1 FROM "territory" t WHERE t."channelId" = ch."id"))
             GROUP BY c."departmentId", d."name", ch."id", ch."name"
             ORDER BY d."name" NULLS LAST, c."departmentId" NULLS LAST, ch."name"`,
            [todayIso(), departments],
            CARDS_CEILING,
        );
        return rows.map(row => ({
            departmentErpId: row.departmentErpId,
            departmentName: row.departmentName,
            channelId: String(row.channelId),
            channelName: row.channelName,
            total: row.total,
            withTerritory: row.withTerritory,
            withoutTerritory: row.total - row.withTerritory,
        }));
    }

    async withoutTerritory(
        ctx: RequestContext,
        channelId: number,
        options: UnassignedListOptions | null | undefined,
    ): Promise<{ items: UnassignedCounterpartyDto[]; totalItems: number }> {
        const departments = await this.departmentsOf(ctx);
        const today = todayIso();
        const qb = unassignedBase(
            this.connection.getRepository(ctx, Counterparty).createQueryBuilder('c'),
            channelId,
            today,
            departments,
        );
        const term = options?.search?.trim();
        if (term) {
            qb.andWhere(
                '(c."shortName" ILIKE :unassignedSearch OR c."erpId" ILIKE :unassignedSearch)',
                {
                    unassignedSearch: `%${term.replace(/[\\%_]/g, '\\$&')}%`,
                },
            );
        }
        applyUnassignedFilter(qb, today, options?.filter ?? undefined);
        const totalItems = await qb.getCount();
        const take = clampTake(options?.take ?? undefined);
        if (take === 0) return { items: [], totalItems };
        applyUnassignedSort(qb, today, options?.sort ?? undefined);
        const rows = await qb
            .select([
                'c.id AS "id"',
                'c."erpId" AS "erpId"',
                'c."shortName" AS "name"',
                'c."departmentId" AS "departmentErpId"',
            ])
            .addSelect(
                `(SELECT d."name" FROM "department" d WHERE d."erpId" = c."departmentId")`,
                'departmentName',
            )
            .addSelect(daysWithoutSql(today), 'daysWithout')
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getRawMany<{
                id: number;
                erpId: string;
                name: string;
                departmentErpId: string | null;
                departmentName: string | null;
                daysWithout: number;
            }>();
        return {
            items: rows.map(row => ({
                id: String(row.id),
                erpId: row.erpId,
                name: row.name,
                departmentErpId: row.departmentErpId,
                departmentName: row.departmentName,
                daysWithout: Number(row.daysWithout),
            })),
            totalItems,
        };
    }

    // null = the whole company; an empty list = nothing (a manager has no control view).
    private async departmentsOf(ctx: RequestContext): Promise<string[] | null> {
        const scope = await this.scopes.resolve(ctx);
        if (scope.kind === 'all') return null;
        return scope.kind === 'department' ? (scope.departmentErpIds ?? []) : [];
    }
}
