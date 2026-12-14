import { Injectable } from '@nestjs/common';
import { ForbiddenError, RequestContext, TransactionalConnection } from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { Partner, PartnerOwnerLookupService, PartnerScopeService } from '@mivend/plugin-partners';
import { clampSkip, clampTake, ctxQuery, findBounded, partnerOwnerSql } from 'shared';
import { In } from 'typeorm';
import type { SelectQueryBuilder } from 'typeorm';

import { todayIso } from '../date-rules';
import { PartnerTerritoryMember } from '../entities/partner-territory-member.entity';
import { Territory } from '../entities/territory.entity';
import { visibilityClause } from '../scope-rules';
import { TerritoryScopeService } from '../territory-scope.service';
import type {
    PartnerTerritoryConflictDto,
    PartnerTerritoryMemberDto,
    PartnerTerritoryMemberListOptions,
    TerritoryPartnerRowDto,
} from './partner-territory-types';
import {
    counterpartiesBehind,
    counterpartyVisibility,
    type BehindWhen,
    type CounterpartyVisibility,
} from './partner-member-counterparties';
import {
    CONFLICT_COUNT_SQL,
    CONFLICT_PAGE_SQL,
    conflictDetails,
    type ConflictRow,
} from './partner-territory-conflicts';

type Page<T> = { items: T[]; totalItems: number };

interface MemberRow {
    id: number;
    uuid: string;
    partnerId: number;
    partnerNumber: string | null;
    partnerName: string | null;
    territoryId: number;
    territoryName: string;
    channelId: number;
    kind: string;
    validFrom: string;
    validTo: string | null;
}

// Reads follow the territory scope; the partner's own number and name follow the partner scope.
@Injectable()
export class PartnerTerritoryReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly partnerScopes: PartnerScopeService,
        private readonly owners: PartnerOwnerLookupService,
        private readonly counterparties: CounterpartyService,
    ) {}

    // The counterparties behind each partner follow the counterparty right and scope; the partner fields follow the partner scope.
    async byTerritory(
        ctx: RequestContext,
        territoryId: number,
        options: PartnerTerritoryMemberListOptions | null | undefined,
    ): Promise<Page<TerritoryPartnerRowDto>> {
        const visibility = await counterpartyVisibility(this.counterparties, ctx);
        const page = await this.page(
            ctx,
            options,
            qb => qb.andWhere('"m"."territoryId" = :territoryId', { territoryId }),
            visibility,
        );
        const when: BehindWhen = options?.asOf
            ? { mode: 'on', day: options.asOf }
            : options?.includeClosed
              ? { mode: 'any', day: todayIso() }
              : { mode: 'notEnded', day: todayIso() };
        const behind = await counterpartiesBehind(
            this.connection,
            ctx,
            page.items.map(row => Number(row.id)),
            when,
            visibility,
        );
        return {
            totalItems: page.totalItems,
            items: page.items.map(row => {
                if (row.partnerName === null) {
                    return {
                        ...row,
                        visibleCounterpartyCount: null,
                        hiddenCounterpartyCount: null,
                        counterparties: [],
                    };
                }
                const found = behind.get(row.id);
                return {
                    ...row,
                    visibleCounterpartyCount: found?.visibleCount ?? 0,
                    hiddenCounterpartyCount: found?.hiddenCount ?? 0,
                    counterparties: found?.items ?? [],
                };
            }),
        };
    }

    async byPartner(
        ctx: RequestContext,
        partnerId: number,
        options: PartnerTerritoryMemberListOptions | null | undefined,
    ): Promise<Page<PartnerTerritoryMemberDto>> {
        return this.page(
            ctx,
            options,
            qb => qb.andWhere('"m"."partnerId" = :partnerId', { partnerId }),
            await counterpartyVisibility(this.counterparties, ctx),
        );
    }

    async conflicts(
        ctx: RequestContext,
        take: number | null | undefined,
        skip: number | null | undefined,
    ): Promise<Page<PartnerTerritoryConflictDto>> {
        if (
            (await this.scopes.resolve(ctx)).kind !== 'all' ||
            !(await this.partnerScopes.resolve(ctx)).all
        ) {
            throw new ForbiddenError();
        }
        const day = todayIso();
        const [{ n }] = await ctxQuery<Array<{ n: number }>>(
            this.connection,
            ctx,
            CONFLICT_COUNT_SQL,
            [day],
        );
        const limit = clampTake(take ?? undefined);
        if (limit === 0) return { items: [], totalItems: Number(n) };
        const rows = await ctxQuery<ConflictRow[]>(this.connection, ctx, CONFLICT_PAGE_SQL, [
            day,
            limit,
            clampSkip(skip ?? undefined),
        ]);
        return { items: await conflictDetails(this.connection, ctx, rows), totalItems: Number(n) };
    }

    // The written rows as the API shows them: the partner number and name only inside the caller's partner scope.
    async describe(
        ctx: RequestContext,
        rows: readonly PartnerTerritoryMember[],
    ): Promise<PartnerTerritoryMemberDto[]> {
        const partnerScope = await this.partnerScopes.resolve(ctx);
        const partners = await findBounded(
            this.connection.getRepository(ctx, Partner),
            {
                where: { id: In([...new Set(rows.map(r => r.partnerId))]) },
                select: { id: true, number: true, name: true },
            },
            rows.length + 1,
        );
        const ownerOf = await this.owners.ownersOf(ctx, [...new Set(rows.map(r => r.partnerId))]);
        const territories = await findBounded(
            this.connection.getRepository(ctx, Territory),
            {
                where: { id: In([...new Set(rows.map(r => r.territoryId))]) },
                select: { id: true, name: true },
            },
            rows.length + 1,
        );
        return rows.map(row => {
            const partner = partners.find(p => Number(p.id) === row.partnerId);
            const visible =
                partner !== undefined &&
                (partnerScope.all ||
                    partnerScope.administratorIds.includes(ownerOf.get(row.partnerId) ?? ''));
            return {
                id: String(row.id),
                uuid: row.uuid,
                partnerId: String(row.partnerId),
                partnerNumber: visible ? partner.number : null,
                partnerName: visible ? partner.name : null,
                territoryId: String(row.territoryId),
                territoryName: territories.find(t => Number(t.id) === row.territoryId)?.name ?? '',
                channelId: String(row.channelId),
                kind: row.kind,
                validFrom: row.validFrom,
                validTo: row.validTo,
            };
        });
    }

    private async page(
        ctx: RequestContext,
        options: PartnerTerritoryMemberListOptions | null | undefined,
        narrow: (
            qb: SelectQueryBuilder<PartnerTerritoryMember>,
        ) => SelectQueryBuilder<PartnerTerritoryMember>,
        visibility: CounterpartyVisibility,
    ): Promise<Page<PartnerTerritoryMemberDto>> {
        const scope = await this.scopes.resolve(ctx);
        const partnerScope = await this.partnerScopes.resolve(ctx);
        const visible = partnerScope.all
            ? 'TRUE'
            : partnerScope.administratorIds.length
              ? `${partnerOwnerSql('"p"."id"')} IN (:...partnerOwners)`
              : 'FALSE';
        const qb = this.connection
            .getRepository(ctx, PartnerTerritoryMember)
            .createQueryBuilder('m')
            .innerJoin('territory', 't', '"t"."id" = "m"."territoryId"')
            .innerJoin('partner', 'p', '"p"."id" = "m"."partnerId"');
        const clause = visibilityClause(scope);
        if (clause) qb.where(clause.sql, clause.params);
        narrow(qb);
        qb.setParameters({ partnerOwners: partnerScope.administratorIds, ...visibility.params });
        const term = options?.search?.trim();
        if (term) {
            qb.andWhere(
                `(${visible} AND ("p"."name" ILIKE :memberSearch OR "p"."number" ILIKE :memberSearch
                    OR EXISTS (SELECT 1 FROM "partner_counterparty" "sl" JOIN "counterparty" "sc" ON "sc"."id" = "sl"."counterpartyId"
                        WHERE "sl"."partnerId" = "m"."partnerId" AND ("sl"."validTo" IS NULL OR "sl"."validTo" > :searchDay)
                        AND ${visibility.expr('sc')}
                        AND ("sc"."shortName" ILIKE :memberSearch OR "sc"."erpId" ILIKE :memberSearch OR "sc"."inn" ILIKE :memberSearch))))`,
                {
                    memberSearch: `%${term.replace(/[\\%_]/g, '\\$&')}%`,
                    searchDay: todayIso(),
                },
            );
        }
        const day = options?.asOf ?? null;
        if (day) {
            qb.andWhere(
                '"m"."validFrom" <= :day AND ("m"."validTo" IS NULL OR "m"."validTo" > :day)',
                { day },
            );
        } else if (!options?.includeClosed) {
            qb.andWhere('("m"."validTo" IS NULL OR "m"."validTo" > :notEnded)', {
                notEnded: todayIso(),
            });
        }
        const totalItems = await qb.getCount();
        const take = clampTake(options?.take ?? undefined);
        if (take === 0) return { items: [], totalItems };
        const rows = await qb
            .select(['"m"."id" AS "id"', '"m"."uuid" AS "uuid"', '"m"."partnerId" AS "partnerId"'])
            .addSelect('"m"."territoryId"', 'territoryId')
            .addSelect('"t"."name"', 'territoryName')
            .addSelect('"m"."channelId"', 'channelId')
            .addSelect('"m"."kind"', 'kind')
            .addSelect(`CASE WHEN ${visible} THEN "p"."number" END`, 'partnerNumber')
            .addSelect(`CASE WHEN ${visible} THEN "p"."name" END`, 'partnerName')
            .addSelect('"m"."validFrom"::text', 'validFrom')
            .addSelect('"m"."validTo"::text', 'validTo')
            .orderBy('"p"."name"', 'ASC')
            .addOrderBy('"m"."id"', 'ASC')
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getRawMany<MemberRow>();
        return {
            items: rows.map(row => ({
                id: String(row.id),
                uuid: row.uuid,
                partnerId: String(row.partnerId),
                partnerNumber: row.partnerNumber,
                partnerName: row.partnerName,
                territoryId: String(row.territoryId),
                territoryName: row.territoryName,
                channelId: String(row.channelId),
                kind: row.kind,
                validFrom: row.validFrom,
                validTo: row.validTo,
            })),
            totalItems,
        };
    }
}
