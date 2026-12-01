import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { clampTake, ctxQuery, ctxQueryBounded } from 'shared';

import { SalesChannel } from './entities/sales-channel.entity';
import { TerritoryControl } from './entities/territory-control.entity';
import { likeTerm } from './sales-channel-rules';
import type { CounterpartyGroupDto, TerritoryControlDto } from './types';

const CONTROLS_CEILING = 5_000;

// Single-statement writes on a unique pair: a repeated set or unset is a no-op, so no lock is needed.
@Injectable()
export class TerritoryControlService {
    constructor(private readonly connection: TransactionalConnection) {}

    list(ctx: RequestContext): Promise<TerritoryControlDto[]> {
        return ctxQueryBounded<TerritoryControlDto>(
            this.connection,
            ctx,
            `SELECT tc."groupErpId", COALESCE(g."name", tc."groupErpId") AS "groupName",
                    tc."channelId"::text AS "channelId", ch."name" AS "channelName"
             FROM "territory_control" tc
             JOIN "sales_channel" ch ON ch."id" = tc."channelId"
             LEFT JOIN "counterparty_group_erp" g ON g."erpId" = tc."groupErpId"
             ORDER BY "groupName", ch."name"`,
            [],
            CONTROLS_CEILING,
        );
    }

    groups(
        ctx: RequestContext,
        options: { search?: string | null; take?: number | null } | null | undefined,
    ): Promise<CounterpartyGroupDto[]> {
        const term = options?.search?.trim();
        const take = options?.take == null ? CONTROLS_CEILING : clampTake(options.take);
        return ctxQuery<CounterpartyGroupDto[]>(
            this.connection,
            ctx,
            `WITH RECURSIVE tree("root", "gid") AS (
                SELECT "erpId", "erpId" FROM "counterparty_group_erp"
                UNION
                SELECT t."root", g."erpId" FROM tree t JOIN "counterparty_group_erp" g ON g."parentId" = t."gid"),
             cnt AS (
                SELECT t."root", COUNT(c.id)::int AS n FROM tree t
                  JOIN "counterparty" c ON c."erpGroupLabel" = t."gid" AND c."isActive" = true
                 GROUP BY t."root"),
             up("start", "cur", "path", "depth") AS (
                SELECT "erpId", "parentId", ''::text, 0 FROM "counterparty_group_erp"
                UNION
                SELECT up."start", p."parentId",
                       p."name" || CASE WHEN up."path" = '' THEN '' ELSE ' › ' || up."path" END, up."depth" + 1
                  FROM up JOIN "counterparty_group_erp" p ON p."erpId" = up."cur" WHERE up."depth" < 20),
             paths AS (SELECT DISTINCT ON ("start") "start", "path" FROM up ORDER BY "start", "depth" DESC)
             SELECT g."erpId" AS "erpId", g."name" AS "name", COALESCE(pa."path", '') AS "path",
                    COALESCE(cnt.n, 0) AS "counterparties"
               FROM "counterparty_group_erp" g
               LEFT JOIN paths pa ON pa."start" = g."erpId"
               LEFT JOIN cnt ON cnt."root" = g."erpId"
              WHERE g."isDeleted" = false AND g."name" IS NOT NULL
                AND ($1::text IS NULL OR g."name" ILIKE $1 ESCAPE '\\')
              ORDER BY COALESCE(pa."path", ''), g."name", g."erpId"
              LIMIT $2`,
            [term ? likeTerm(term) : null, take],
        );
    }

    async set(
        ctx: RequestContext,
        groupErpId: string,
        channelId: number,
        controlled: boolean,
    ): Promise<boolean> {
        const repo = this.connection.getRepository(ctx, TerritoryControl);
        if (!controlled) {
            await repo.delete({ groupErpId, channelId });
            return false;
        }
        const channel = await this.connection.getRepository(ctx, SalesChannel).findOneBy({
            id: channelId,
        });
        if (!channel) throw new EntityNotFoundError('SalesChannel', String(channelId));
        if (!channel.active) throw new UserInputError('The sales channel is not active');
        const known = await ctxQueryBounded<{ erpId: string }>(
            this.connection,
            ctx,
            `SELECT "erpId" FROM "counterparty_group_erp" WHERE "erpId" = $1 AND "isDeleted" = false`,
            [groupErpId],
            1,
        );
        if (known.length === 0) throw new EntityNotFoundError('CounterpartyGroup', groupErpId);
        await repo
            .createQueryBuilder()
            .insert()
            .values(new TerritoryControl({ groupErpId, channelId }))
            .orIgnore()
            .execute();
        return true;
    }
}
