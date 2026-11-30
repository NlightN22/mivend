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
            `SELECT g."erpId" AS "erpId", g."name" AS "name"
             FROM "counterparty_group_erp" g
             WHERE g."isDeleted" = false AND g."name" IS NOT NULL
               AND ($1::text IS NULL OR g."name" ILIKE $1 ESCAPE '\\')
             ORDER BY g."name", g."erpId"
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
