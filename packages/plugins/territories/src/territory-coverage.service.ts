import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Partner } from '@mivend/plugin-partners';
import { clampSkip, clampTake, ctxQueryBounded, partnerOwnerSql } from 'shared';

import { todayIso } from './date-rules';
import { TerritoryScopeService } from './territory-scope.service';
import { CONTROL_TREE_SQL } from './control-closure';
import type {
    TerritoryCoverageCardDto,
    UnassignedPartnerDto,
    UnassignedListOptions,
} from './types';
import {
    applyUnassignedFilter,
    applyUnassignedSort,
    daysWithoutSql,
    COUNTERPARTIES_SQL,
    unassignedBase,
} from './unassigned-query';

const CARDS_CEILING = 5_000;

// Control views for heads: the partners whose derived owner is in the head's team, never the counterparty visibility scope.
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
                    ch."id" AS "channelId", ch."name" AS "channelName", COUNT(sp."partnerId")::int AS "total",
                    (COUNT(sp."partnerId") FILTER (WHERE o."partnerId" IS NOT NULL))::int AS "withTerritory"
             FROM "territory_control" tc
             JOIN "sales_channel" ch ON ch."id" = tc."channelId"
             LEFT JOIN counterparty_group_erp g ON g."erpId" = tc."groupErpId"
             LEFT JOIN (SELECT DISTINCT tree."root", tree."channelId", p.id AS "partnerId"
                        FROM ${CONTROL_TREE_SQL} tree
                        JOIN "counterparty" c ON c."erpGroupLabel" = tree."gid" AND c."isActive" = true
                        JOIN "partner_counterparty" pc ON pc."counterpartyId" = c.id
                             AND pc."validFrom" <= $1::date AND (pc."validTo" IS NULL OR pc."validTo" > $1::date)
                        JOIN "partner" p ON p.id = pc."partnerId" AND p."status" = 'active' AND p."retiredIntoPartnerId" IS NULL
                        WHERE $2::text[] IS NULL OR ${partnerOwnerSql('p.id', '$1::date')} = ANY($2)) sp
               ON sp."root" = tc."groupErpId" AND sp."channelId" = tc."channelId"
             LEFT JOIN (SELECT DISTINCT "partnerId", "channelId" FROM "partner_territory_member"
                        WHERE "kind" = 'primary' AND ("validTo" IS NULL OR "validTo" > $1::date)) o
               ON o."partnerId" = sp."partnerId" AND o."channelId" = ch.id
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
    ): Promise<{ items: UnassignedPartnerDto[]; totalItems: number }> {
        const team = await this.teamOf(ctx);
        const today = todayIso();
        const channel = Math.trunc(channelId);
        const qb = unassignedBase(
            this.connection.getRepository(ctx, Partner).createQueryBuilder('p'),
            channel,
            today,
            team,
        );
        const term = options?.search?.trim();
        if (term) {
            qb.andWhere(
                '(p."name" ILIKE :unassignedSearch OR p."number" ILIKE :unassignedSearch)',
                {
                    unassignedSearch: `%${term.replace(/[\\%_]/g, '\\$&')}%`,
                },
            );
        }
        applyUnassignedFilter(qb, today, channel, options?.filter ?? undefined);
        const totalItems = await qb.getCount();
        const take = clampTake(options?.take ?? undefined);
        if (take === 0) return { items: [], totalItems };
        applyUnassignedSort(qb, today, channel, options?.sort ?? undefined);
        const rows = await qb
            .select([
                'p.id AS "id"',
                'p.uuid AS "uuid"',
                'p.number AS "number"',
                'p.name AS "name"',
            ])
            .addSelect(
                COUNTERPARTIES_SQL(String(channel), `DATE '${today}'`),
                'counterpartiesCount',
            )
            .addSelect(daysWithoutSql(today), 'daysWithout')
            .addSelect('ch.id', 'channelId')
            .addSelect('ch.name', 'channelName')
            .innerJoin('sales_channel', 'ch', `ch.id = ${channel}`)
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getRawMany<{
                id: number;
                uuid: string;
                number: string;
                name: string;
                counterpartiesCount: number;
                daysWithout: number;
                channelId: number;
                channelName: string;
            }>();
        return {
            items: rows.map(row => ({
                id: String(row.id),
                uuid: row.uuid,
                number: row.number,
                name: row.name,
                counterpartiesCount: Number(row.counterpartiesCount),
                channelId: String(row.channelId),
                channelName: row.channelName,
                daysWithout: Number(row.daysWithout),
            })),
            totalItems,
        };
    }

    // null = the whole company; an empty list = nothing (a manager has no control view).
    private async teamOf(ctx: RequestContext): Promise<string[] | null> {
        const scope = await this.scopes.resolve(ctx);
        if (scope.kind === 'all') return null;
        return scope.kind === 'team' ? (scope.teamAdministratorIds ?? []) : [];
    }
}
