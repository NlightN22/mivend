import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Counterparty } from '@mivend/plugin-counterparty';
import { clampSkip, clampTake, ctxQueryBounded } from 'shared';

import { todayIso } from './date-rules';
import { TerritoryScopeService } from './territory-scope.service';
import { CONTROL_TREE_SQL } from './control-closure';
import { derivedMembershipSql } from './partner-territory/derived-membership-sql';
import type {
    TerritoryCoverageCardDto,
    UnassignedCounterpartyDto,
    UnassignedListOptions,
    UnassignedReason,
} from './types';
import {
    applyUnassignedFilter,
    applyUnassignedSort,
    daysWithoutSql,
    REASON_SQL,
    unassignedBase,
} from './unassigned-query';

const CARDS_CEILING = 5_000;

// Control views for heads: the counterparties whose ERP manager is in the head's team, never the counterparty visibility scope.
@Injectable()
export class TerritoryCoverageService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
    ) {}

    async cards(ctx: RequestContext): Promise<TerritoryCoverageCardDto[]> {
        const team = await this.teamOf(ctx);
        if (team !== null && team.length === 0) return [];
        const rows = await ctxQueryBounded<{
            groupErpId: string;
            groupName: string;
            channelId: number;
            channelName: string;
            total: number;
            withTerritory: number;
        }>(
            this.connection,
            ctx,
            `SELECT tc."groupErpId" AS "groupErpId", COALESCE(g."name", tc."groupErpId") AS "groupName",
                    ch."id" AS "channelId", ch."name" AS "channelName", COUNT(c.id)::int AS "total",
                    (COUNT(c.id) FILTER (WHERE o."counterpartyId" IS NOT NULL))::int AS "withTerritory"
             FROM "territory_control" tc
             JOIN "sales_channel" ch ON ch."id" = tc."channelId"
             LEFT JOIN ${CONTROL_TREE_SQL} tree ON tree."root" = tc."groupErpId" AND tree."channelId" = tc."channelId"
             LEFT JOIN "counterparty" c ON c."erpGroupLabel" = tree."gid" AND c."isActive" = true
                  AND ($2::text[] IS NULL OR c."managerErpId" = ANY($2))
             LEFT JOIN "counterparty_group_erp" g ON g."erpId" = tc."groupErpId"
             LEFT JOIN (SELECT DISTINCT "counterpartyId", "channelId" FROM (${derivedMembershipSql()}) d
                        WHERE "kind" = 'primary' AND ("validTo" IS NULL OR "validTo" > $1::date)) o
               ON o."counterpartyId" = c.id AND o."channelId" = ch.id
             GROUP BY tc."groupErpId", g."name", ch."id", ch."name"
             ORDER BY "groupName", ch."name"`,
            [todayIso(), team],
            CARDS_CEILING,
        );
        return rows.map(row => ({
            groupErpId: row.groupErpId,
            groupName: row.groupName,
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
        const team = await this.teamOf(ctx);
        const today = todayIso();
        const qb = unassignedBase(
            this.connection.getRepository(ctx, Counterparty).createQueryBuilder('c'),
            channelId,
            today,
            team,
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
                'c."erpGroupLabel" AS "groupErpId"',
            ])
            .addSelect(
                `(SELECT g."name" FROM "counterparty_group_erp" g WHERE g."erpId" = c."erpGroupLabel")`,
                'groupName',
            )
            .addSelect(daysWithoutSql(today), 'daysWithout')
            .addSelect(REASON_SQL(':reasonToday'), 'reason')
            .setParameter('reasonToday', today)
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getRawMany<{
                id: number;
                erpId: string;
                name: string;
                groupErpId: string | null;
                groupName: string | null;
                daysWithout: number;
                reason: UnassignedReason;
            }>();
        return {
            items: rows.map(row => ({
                id: String(row.id),
                erpId: row.erpId,
                name: row.name,
                groupErpId: row.groupErpId,
                groupName: row.groupName,
                daysWithout: Number(row.daysWithout),
                reason: row.reason,
            })),
            totalItems,
        };
    }

    // null = the whole company; an empty list = nothing (a manager has no control view).
    private async teamOf(ctx: RequestContext): Promise<string[] | null> {
        const scope = await this.scopes.resolve(ctx);
        if (scope.kind === 'all') return null;
        return scope.kind === 'team' ? (scope.teamErpIds ?? []) : [];
    }
}
