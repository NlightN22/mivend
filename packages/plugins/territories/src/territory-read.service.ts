import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Counterparty, CounterpartyService } from '@mivend/plugin-counterparty';
import { clampSkip, clampTake, ctxQueryBounded, findBounded, getManyBounded } from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import { todayIso } from './date-rules';
import { SalesChannel } from './entities/sales-channel.entity';
import { Territory } from './entities/territory.entity';
import { TerritoryAssignee } from './entities/territory-assignee.entity';
import { TerritoryMember } from './entities/territory-member.entity';
import { canWriteTerritory, visibilityClause } from './scope-rules';
import { applyTerritoryFilter, applyTerritorySort } from './territory-list-query';
import { TerritoryScopeService } from './territory-scope.service';
import type {
    TerritoryAssigneeDto,
    TerritoryDto,
    TerritoryListOptions,
    TerritoryMemberDto,
    TerritoryMemberListOptions,
    TerritoryScope,
} from './types';

const ASSIGNEES_CEILING = 1_000;

// Reads inside the caller's territory scope; an invisible territory answers like a missing one.
@Injectable()
export class TerritoryReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly counterparties: CounterpartyService,
    ) {}

    async list(
        ctx: RequestContext,
        options: TerritoryListOptions | null | undefined,
    ): Promise<{ items: TerritoryDto[]; totalItems: number }> {
        const scope = await this.scopes.resolve(ctx);
        const qb = this.baseQuery(ctx, scope);
        const term = options?.search?.trim();
        if (term) {
            qb.andWhere('"t"."name" ILIKE :termSearch', {
                termSearch: `%${term.replace(/[\\%_]/g, '\\$&')}%`,
            });
        }
        applyTerritoryFilter(qb, options?.filter ?? undefined);
        const totalItems = await qb.getCount();
        const take = clampTake(options?.take ?? undefined);
        if (take === 0) return { items: [], totalItems };
        applyTerritorySort(qb, options?.sort ?? undefined);
        const rows = await qb
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getMany();
        return { items: await this.hydrate(ctx, rows, scope), totalItems };
    }

    async get(ctx: RequestContext, id: number): Promise<TerritoryDto | null> {
        const scope = await this.scopes.resolve(ctx);
        const row = await this.baseQuery(ctx, scope).andWhere('"t"."id" = :id', { id }).getOne();
        return row ? (await this.hydrate(ctx, [row], scope))[0] : null;
    }

    async members(
        ctx: RequestContext,
        territoryId: number,
        options: TerritoryMemberListOptions | null | undefined,
    ): Promise<{ items: TerritoryMemberDto[]; totalItems: number }> {
        if (!(await this.get(ctx, territoryId))) return { items: [], totalItems: 0 };
        const qb = this.connection
            .getRepository(ctx, TerritoryMember)
            .createQueryBuilder('m')
            .innerJoin(Counterparty, 'c', '"c"."id" = "m"."counterpartyId"')
            .where('"m"."territoryId" = :territoryId', { territoryId });
        const day = options?.asOf ?? null;
        if (day) {
            qb.andWhere(
                '"m"."validFrom" <= :day AND ("m"."validTo" IS NULL OR "m"."validTo" > :day)',
                { day },
            );
        } else if (!options?.includeClosed) {
            qb.andWhere('"m"."validTo" IS NULL');
        }
        const totalItems = await qb.getCount();
        const take = clampTake(options?.take ?? undefined);
        if (take === 0) return { items: [], totalItems };
        const rows = await qb
            .select([
                '"m"."id" AS "id"',
                '"m"."uuid" AS "uuid"',
                '"m"."counterpartyId" AS "counterpartyId"',
            ])
            .addSelect('"m"."validFrom"::text', 'validFrom')
            .addSelect('"m"."validTo"::text', 'validTo')
            .addSelect('"c"."erpId"', 'erpId')
            .addSelect('"c"."shortName"', 'name')
            .orderBy('"c"."shortName"', 'ASC')
            .addOrderBy('"m"."id"', 'ASC')
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getRawMany<{
                id: number;
                uuid: string;
                counterpartyId: number;
                validFrom: string;
                validTo: string | null;
                erpId: string;
                name: string;
            }>();
        return {
            items: rows.map(row => ({
                id: String(row.id),
                uuid: row.uuid,
                territoryId: String(territoryId),
                counterpartyId: String(row.counterpartyId),
                counterpartyErpId: row.erpId,
                counterpartyName: row.name,
                validFrom: row.validFrom,
                validTo: row.validTo,
            })),
            totalItems,
        };
    }

    // Active counterparties with no current member record in the channel (exception state), inside the caller's counterparty scope.
    async counterpartiesWithoutTerritory(
        ctx: RequestContext,
        channelId: number,
        options: { take?: number | null; skip?: number | null } | null | undefined,
    ): Promise<{ items: Array<{ id: string; erpId: string; name: string }>; totalItems: number }> {
        const qb = await this.counterparties.visibleFilteredQb(ctx, {});
        qb.andWhere('c.isActive = true').andWhere(
            `NOT EXISTS (SELECT 1 FROM "territory_member" "om" WHERE "om"."counterpartyId" = c.id
                AND "om"."channelId" = :orphanChannel AND "om"."validTo" IS NULL)`,
            { orphanChannel: channelId },
        );
        const totalItems = await qb.getCount();
        const take = clampTake(options?.take ?? undefined);
        if (take === 0) return { items: [], totalItems };
        const rows = await qb
            .orderBy('c.shortName', 'ASC')
            .addOrderBy('c.id', 'ASC')
            .skip(clampSkip(options?.skip ?? undefined))
            .take(take)
            .getMany();
        return {
            items: rows.map(row => ({ id: String(row.id), erpId: row.erpId, name: row.shortName })),
            totalItems,
        };
    }

    async assignees(ctx: RequestContext, territoryId: number): Promise<TerritoryAssigneeDto[]> {
        if (!(await this.get(ctx, territoryId))) return [];
        const rows = await findBounded(
            this.connection.getRepository(ctx, TerritoryAssignee),
            { where: { territoryId }, order: { validFrom: 'DESC', id: 'DESC' } },
            ASSIGNEES_CEILING,
        );
        return rows.map(row => ({
            id: String(row.id),
            uuid: row.uuid,
            territoryId: String(row.territoryId),
            administratorId: row.administratorId,
            validFrom: row.validFrom,
            validTo: row.validTo,
        }));
    }

    private baseQuery(ctx: RequestContext, scope: TerritoryScope): SelectQueryBuilder<Territory> {
        const qb = this.connection.getRepository(ctx, Territory).createQueryBuilder('t');
        const visibility = visibilityClause(scope);
        if (visibility) qb.where(visibility.sql, visibility.params);
        return qb;
    }

    private async hydrate(
        ctx: RequestContext,
        rows: Territory[],
        scope: TerritoryScope,
    ): Promise<TerritoryDto[]> {
        if (rows.length === 0) return [];
        const ids = rows.map(row => Number(row.id));
        const day = todayIso();
        const assignees = await getManyBounded(
            this.connection
                .getRepository(ctx, TerritoryAssignee)
                .createQueryBuilder('a')
                .where('"a"."territoryId" IN (:...ids)', { ids })
                .andWhere(
                    '"a"."validFrom" <= :day AND ("a"."validTo" IS NULL OR "a"."validTo" > :day)',
                    { day },
                ),
            ids.length,
        );
        const counts = await ctxQueryBounded<{ territoryId: number; count: string }>(
            this.connection,
            ctx,
            `SELECT "territoryId", COUNT(*) AS "count" FROM "territory_member"
             WHERE "territoryId" = ANY($1) AND "validFrom" <= $2 AND ("validTo" IS NULL OR "validTo" > $2)
             GROUP BY "territoryId"`,
            [ids, day],
            ids.length,
        );
        const channels = await getManyBounded(
            this.connection
                .getRepository(ctx, SalesChannel)
                .createQueryBuilder('ch')
                .where('"ch"."id" IN (:...channelIds)', {
                    channelIds: [...new Set(rows.map(row => row.channelId))],
                }),
            ids.length,
        );
        const countOf = new Map(counts.map(row => [row.territoryId, Number(row.count)]));
        return rows.map(row => ({
            id: String(row.id),
            uuid: row.uuid,
            name: row.name,
            departmentErpId: row.departmentErpId,
            channelId: String(row.channelId),
            channelName: channels.find(c => Number(c.id) === row.channelId)?.name ?? '',
            status: row.status,
            currentAssigneeId:
                assignees.find(a => a.territoryId === Number(row.id))?.administratorId ?? null,
            currentMemberCount: countOf.get(Number(row.id)) ?? 0,
            canEdit: canWriteTerritory(scope, row),
        }));
    }
}
