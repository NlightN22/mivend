import { Injectable } from '@nestjs/common';
import type { SelectQueryBuilder } from 'typeorm';
import { ForbiddenError, RequestContext, TransactionalConnection } from '@vendure/core';
import { StaffPosition } from '@mivend/plugin-partners';

import { AdministratorDirectory } from '../administrator-directory';
import { todayIso } from '../date-rules';
import { Territory } from '../entities/territory.entity';
import { visibilityClause } from '../scope-rules';
import { TerritoryScopeService } from '../territory-scope.service';
import type {
    PositionListOptions,
    StaffPositionDto,
    TerritoryVacancyDto,
    VacancyListOptions,
} from './position-types';
import { applyVacancyFilter } from './vacancy-list-query';
import { positionVisibilityClause } from './position-scope';

const MAX_PAGE = 200;
const DEFAULT_PAGE = 50;
const SHOWN_TERRITORIES = 3;

const page = (options?: PositionListOptions): { take: number; skip: number } => ({
    take: Math.min(Math.max(options?.take ?? DEFAULT_PAGE, 1), MAX_PAGE),
    skip: Math.max(options?.skip ?? 0, 0),
});

const searchPattern = (search: string | null | undefined): string | null => {
    const text = search?.trim().toLowerCase();
    return text ? `%${text.replace(/[\\%_]/g, c => `\\${c}`)}%` : null;
};

interface PositionRow {
    id: number;
    uuid: string;
    name: string;
    head: string | null;
    holder: string | null;
    since: string | null;
    territories: string;
}

@Injectable()
export class StaffPositionReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly directory: AdministratorDirectory,
    ) {}

    // The positions of the caller's area, vacancies first; a manager (own scope) has none.
    async list(
        ctx: RequestContext,
        options?: PositionListOptions,
    ): Promise<{ items: StaffPositionDto[]; totalItems: number }> {
        const scope = await this.scopes.resolve(ctx);
        if (scope.kind === 'own') throw new ForbiddenError();
        const day = todayIso();
        const holder = '"sp"."administratorId"';
        const qb = this.connection
            .getRepository(ctx, StaffPosition)
            .createQueryBuilder('sp')
            .where('1 = 1');
        const visibility = positionVisibilityClause(scope);
        if (visibility) qb.andWhere(visibility.sql, visibility.params);
        const pattern = searchPattern(options?.search);
        if (pattern) qb.andWhere(`lower("sp"."name") LIKE :pattern ESCAPE '\\'`, { pattern });
        if (options?.positionId) qb.andWhere('"sp"."id" = :onlyId', { onlyId: options.positionId });
        if (options?.onlyVacant) qb.andWhere(`${holder} IS NULL`);
        qb.setParameter('listDay', day);
        const totalItems = await qb.getCount();
        const { take, skip } = page(options);
        const rows = await qb
            .select('"sp"."id"', 'id')
            .addSelect('"sp"."uuid"', 'uuid')
            .addSelect('"sp"."name"', 'name')
            .addSelect('"sp"."headAdministratorId"', 'head')
            .addSelect(holder, 'holder')
            .addSelect(
                `(SELECT "h"."validFrom"::text FROM "staff_position_holder" "h" WHERE "h"."positionId" = "sp"."id"
                      AND "h"."validFrom" <= :listDay AND ("h"."validTo" IS NULL OR "h"."validTo" > :listDay))`,
                'since',
            )
            .addSelect(
                `(SELECT count(*) FROM "territory_assignee" "ta" WHERE "ta"."positionId" = "sp"."id"
                      AND "ta"."validFrom" <= :listDay AND ("ta"."validTo" IS NULL OR "ta"."validTo" > :listDay))`,
                'territories',
            )
            .orderBy(`(${holder} IS NULL)`, 'DESC')
            .addOrderBy('"sp"."name"', 'ASC')
            .addOrderBy('"sp"."id"', 'ASC')
            .limit(take)
            .offset(skip)
            .getRawMany<PositionRow>();
        const names = await this.directory.names(
            ctx,
            rows.flatMap(r => [r.head, r.holder].filter((id): id is string => id !== null)),
        );
        return {
            totalItems,
            items: rows.map(r => ({
                id: String(r.id),
                uuid: r.uuid,
                name: r.name,
                headAdministratorId: r.head,
                headName: r.head ? (names.get(r.head) ?? null) : null,
                holderAdministratorId: r.holder,
                holderName: r.holder ? (names.get(r.holder) ?? null) : null,
                holderSince: r.since,
                vacant: r.holder === null,
                territoryCount: Number(r.territories),
            })),
        };
    }

    async byId(ctx: RequestContext, positionId: number): Promise<StaffPositionDto | null> {
        return (await this.list(ctx, { positionId, take: 1 })).items[0] ?? null;
    }

    // Vacant positions that are responsible for an active territory the caller sees (a head sees the ones of the own subtree).
    async vacancies(
        ctx: RequestContext,
        options?: VacancyListOptions,
    ): Promise<{ items: TerritoryVacancyDto[]; totalItems: number }> {
        const scope = await this.scopes.resolve(ctx);
        if (scope.kind === 'own') throw new ForbiddenError();
        const day = todayIso();
        const base = (): SelectQueryBuilder<Territory> => {
            const qb = this.connection
                .getRepository(ctx, Territory)
                .createQueryBuilder('t')
                .innerJoin(
                    'territory_assignee',
                    'ta',
                    '"ta"."territoryId" = "t"."id" AND "ta"."validFrom" <= :vacDay AND ("ta"."validTo" IS NULL OR "ta"."validTo" > :vacDay)',
                )
                .innerJoin(StaffPosition, 'sp', '"sp"."id" = "ta"."positionId"')
                .where(`"t"."status" = 'active'`)
                .andWhere('"sp"."administratorId" IS NULL')
                .setParameter('vacDay', day);
            const visibility = visibilityClause(scope, day);
            if (visibility) qb.andWhere(visibility.sql, visibility.params);
            applyVacancyFilter(qb, options?.filter ?? undefined);
            return qb;
        };
        const counted = await base()
            .select('count(DISTINCT "sp"."id")', 'total')
            .getRawOne<{ total: string }>();
        const { take, skip } = page(options);
        const rows = await base()
            .select('"sp"."id"', 'id')
            .addSelect('"sp"."name"', 'name')
            .addSelect('array_agg(DISTINCT "t"."headAdministratorId")', 'heads')
            .addSelect(
                `(SELECT max("h"."validTo")::text FROM "staff_position_holder" "h" WHERE "h"."positionId" = "sp"."id")`,
                'since',
            )
            .addSelect('count(DISTINCT "t"."id")', 'count')
            .addSelect(`(array_agg(DISTINCT "t"."name"))[1:${SHOWN_TERRITORIES}]`, 'names')
            .groupBy('"sp"."id"')
            .orderBy('count(DISTINCT "t"."id")', 'DESC')
            .addOrderBy('"sp"."name"', 'ASC')
            .addOrderBy('"sp"."id"', 'ASC')
            .limit(take)
            .offset(skip)
            .getRawMany<{
                id: number;
                name: string;
                heads: string[];
                since: string | null;
                count: string;
                names: string[];
            }>();
        const names = await this.directory.names(
            ctx,
            rows.flatMap(r => r.heads),
        );
        return {
            totalItems: Number(counted?.total ?? 0),
            items: rows.map(r => ({
                positionId: String(r.id),
                positionName: r.name,
                headNames: r.heads
                    .map(id => names.get(id) ?? '')
                    .filter(Boolean)
                    .sort(),
                vacantSince: r.since,
                territoryCount: Number(r.count),
                territoryNames: r.names,
            })),
        };
    }
}
