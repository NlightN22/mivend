import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Counterparty } from '@mivend/plugin-counterparty';
import { clampSkip, clampTake, ctxQueryBounded, findBounded, getManyBounded } from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import { AdministratorDirectory } from './administrator-directory';
import { todayIso } from './date-rules';
import { SalesChannel } from './entities/sales-channel.entity';
import { Territory } from './entities/territory.entity';
import { TerritoryAssignee } from './entities/territory-assignee.entity';
import { derivedMembershipSql } from 'shared';
import { positionNames } from './positions/position-names';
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
        private readonly directory: AdministratorDirectory,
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

    // For callers that already passed their own access check (plans): no territory visibility filter.
    async getUnscoped(ctx: RequestContext, id: number): Promise<TerritoryDto | null> {
        const scope: TerritoryScope = {
            kind: 'all',
            administratorId: null,
            teamAdministratorIds: null,
            teamErpIds: null,
        };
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
            .getRepository(ctx, Counterparty)
            .createQueryBuilder('c')
            .innerJoin(
                `(${derivedMembershipSql()})`,
                'm',
                '"m"."counterpartyId" = "c"."id" AND "m"."territoryId" = :territoryId',
                { territoryId },
            );
        const day = options?.asOf ?? null;
        if (day) {
            qb.andWhere(
                '"m"."validFrom" <= :day AND ("m"."validTo" IS NULL OR "m"."validTo" > :day)',
                { day },
            );
        } else if (!options?.includeClosed) {
            // Not ended: the running records and the scheduled ones.
            qb.andWhere('("m"."validTo" IS NULL OR "m"."validTo" > :notEnded)', {
                notEnded: todayIso(),
            });
        }
        const term = options?.search?.trim();
        if (term) {
            qb.andWhere(
                '("c"."shortName" ILIKE :memberSearch OR "c"."erpId" ILIKE :memberSearch OR "c"."inn" ILIKE :memberSearch)',
                { memberSearch: `%${term.replace(/[\\%_]/g, '\\$&')}%` },
            );
        }
        const totalItems = Number(
            (await qb.clone().select('COUNT(*)', 'total').getRawOne<{ total: string }>())?.total ??
                0,
        );
        const take = clampTake(options?.take ?? undefined);
        if (take === 0) return { items: [], totalItems };
        const rows = await qb
            .select('"m"."memberId" || \':\' || "c"."id" || \':\' || "m"."validFrom"', 'id')
            .addSelect('"m"."memberUuid"', 'uuid')
            .addSelect('"c"."id"', 'counterpartyId')
            .addSelect('"m"."partnerId"', 'partnerId')
            .addSelect('"m"."validFrom"::text', 'validFrom')
            .addSelect('"m"."validTo"::text', 'validTo')
            .addSelect('"c"."erpId"', 'erpId')
            .addSelect('"c"."shortName"', 'name')
            .orderBy('"c"."shortName"', 'ASC')
            .addOrderBy('"m"."memberId"', 'ASC')
            .addOrderBy('"c"."id"', 'ASC')
            .addOrderBy('"m"."validFrom"', 'ASC')
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getRawMany<{
                id: string;
                uuid: string;
                counterpartyId: number;
                partnerId: number;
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
                partnerId: String(row.partnerId),
                counterpartyErpId: row.erpId,
                counterpartyName: row.name,
                validFrom: row.validFrom,
                validTo: row.validTo,
            })),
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
        return this.assigneeDtos(ctx, rows);
    }

    // The caller must already have passed the access check of the territory.
    async assigneeDtos(
        ctx: RequestContext,
        rows: TerritoryAssignee[],
    ): Promise<TerritoryAssigneeDto[]> {
        const positions = await positionNames(
            this.connection,
            ctx,
            rows.flatMap(row => row.positionId ?? []),
        );
        const names = await this.directory.names(
            ctx,
            rows.flatMap(row => row.administratorId ?? []),
        );
        return rows.map(row => ({
            id: String(row.id),
            uuid: row.uuid,
            territoryId: String(row.territoryId),
            positionId: row.positionId === null ? null : String(row.positionId),
            positionName: row.positionId === null ? null : (positions.get(row.positionId) ?? ''),
            administratorId: row.administratorId,
            administratorName:
                row.administratorId === null ? null : (names.get(row.administratorId) ?? ''),
            vacant: row.positionId !== null && row.administratorId === null,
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
            `SELECT d."territoryId", COUNT(*) AS "count" FROM (${derivedMembershipSql('$2')}) d
             WHERE d."territoryId" = ANY($1) GROUP BY d."territoryId"`,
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
        const positionOf = new Map(
            assignees.flatMap(a =>
                a.positionId === null ? [] : [[a.territoryId, a.positionId] as const],
            ),
        );
        const assigneeOf = new Map(
            assignees.flatMap(a =>
                a.administratorId === null ? [] : [[a.territoryId, a.administratorId] as const],
            ),
        );
        const positions = await positionNames(this.connection, ctx, [...positionOf.values()]);
        const names = await this.directory.names(ctx, [
            ...rows.map(row => row.headAdministratorId),
            ...assigneeOf.values(),
        ]);
        return rows.map(row => ({
            id: String(row.id),
            uuid: row.uuid,
            name: row.name,
            departmentErpId: row.departmentErpId,
            channelId: String(row.channelId),
            channelName: channels.find(c => Number(c.id) === row.channelId)?.name ?? '',
            status: row.status,
            type: row.type,
            headAdministratorId: row.headAdministratorId,
            headName: names.get(row.headAdministratorId) ?? '',
            currentAssigneeId: assigneeOf.get(Number(row.id)) ?? null,
            currentAssigneeName: names.get(assigneeOf.get(Number(row.id)) ?? '') ?? null,
            currentPositionId: positionOf.has(Number(row.id))
                ? String(positionOf.get(Number(row.id)))
                : null,
            currentPositionName: positions.get(positionOf.get(Number(row.id)) ?? -1) ?? null,
            assigneeVacant: positionOf.has(Number(row.id)) && !assigneeOf.has(Number(row.id)),
            currentMemberCount: countOf.get(Number(row.id)) ?? 0,
            canEdit: canWriteTerritory(scope, row),
        }));
    }
}
