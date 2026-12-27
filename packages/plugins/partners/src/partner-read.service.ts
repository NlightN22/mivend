import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CounterpartyService, type Counterparty } from '@mivend/plugin-counterparty';
import {
    clampSkip,
    clampTake,
    ctxQueryBounded,
    getRawManyBounded,
    likeTerm,
    currencyCodesOf,
    partnerOwnerSql,
} from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import { Partner } from './entities/partner.entity';
import { activeContractCounts } from './partner-contract-count';
import { PartnerCounterparty } from './entities/partner-counterparty.entity';
import {
    assertPartnerListAccess,
    canReadPartnerFigures,
    canReadPartnerTerritories,
} from './partner-list-access';
import {
    LEDGER_CODES_PARAM,
    creditUsedSql,
    openTerritoriesJsonSql,
    turnover12mSql,
} from './partner-list-figures-sql';
import { applyPartnerFilter, applyPartnerSort } from './partner-list-query';
import { PartnerOwnerLookupService } from './owner/partner-owner-lookup.service';
import { PartnerScopeService } from './partner-scope.service';
import { linkedPartnerSql } from './partner-linked-sql';
import type { PartnerCounterpartyDto, PartnerDto, PartnerListOptions, PartnerScope } from './types';

const PAGE_CEILING = 200;
const CANDIDATE_CEILING = 5_000;
const RETIRED_HOPS_MAX = 50;
const SEARCH_MAX = 100;
const LINKS_CEILING = 10_000;

interface FigureRow {
    used: number | null;
    turnover: number | null;
    territories: Array<{ id: string; name: string }>;
}

// Reads inside the caller's partner scope; an invisible partner answers like a missing one.
@Injectable()
export class PartnerReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
        private readonly counterpartyService: CounterpartyService,
        private readonly owners: PartnerOwnerLookupService,
    ) {}

    async list(
        ctx: RequestContext,
        options: PartnerListOptions | null | undefined,
    ): Promise<{ items: PartnerDto[]; totalItems: number }> {
        assertPartnerListAccess(ctx, options?.filter ?? undefined, options?.sort ?? undefined);
        const scope = await this.scopes.resolve(ctx);
        const qb = await this.baseQuery(ctx, scope);
        const visible = await this.counterpartyService.visibleIdsSql(ctx, true);
        qb.setParameter(LEDGER_CODES_PARAM, currencyCodesOf(ctx.channel.defaultCurrencyCode));
        applyPartnerFilter(qb, options?.filter ?? undefined, visible, scope.linked);
        const totalItems = await qb.getCount();
        const take = clampTake(options?.take ?? undefined);
        if (take === 0) return { items: [], totalItems };
        applyPartnerSort(qb, options?.sort ?? undefined, visible, scope.linked);
        const rows = await qb
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getMany();
        return { items: await this.hydrate(ctx, rows), totalItems };
    }

    // Global search: the partner's name or number, or a name or tax id of a counterparty the caller sees.
    async search(ctx: RequestContext, term: string, limit: number): Promise<PartnerDto[]> {
        const linked = (await this.openLinks(ctx))
            .andWhere(
                '(c.shortName ILIKE :psTerm OR c.legalName ILIKE :psTerm OR c.inn ILIKE :psTerm)',
            )
            .select('"l"."partnerId"')
            .orderBy();
        const rows = await (await this.baseQuery(ctx, await this.scopes.resolve(ctx)))
            .andWhere(
                `("p"."name" ILIKE :psTerm OR "p"."number" ILIKE :psTerm OR "p"."id" IN (${linked.getQuery()}))`,
            )
            .setParameters(linked.getParameters())
            .setParameter('psTerm', likeTerm(term))
            .orderBy('"p"."name"', 'ASC')
            .addOrderBy('"p"."id"', 'ASC')
            .limit(limit)
            .getMany();
        return this.hydrate(ctx, rows);
    }

    // Drops a counterparty only when the caller can find its partner instead.
    async excludeHeldByVisiblePartner(
        ctx: RequestContext,
        qb: SelectQueryBuilder<Counterparty>,
    ): Promise<void> {
        const visible = (await this.baseQuery(ctx, await this.scopes.resolve(ctx))).select(
            '"p"."id"',
        );
        qb.andWhere(
            `NOT EXISTS (SELECT 1 FROM "partner_counterparty" "gsl" WHERE "gsl"."counterpartyId" = "c"."id"
                AND "gsl"."validTo" IS NULL AND "gsl"."partnerId" IN (${visible.getQuery()}))`,
        ).setParameters(visible.getParameters());
    }

    async get(ctx: RequestContext, requestedId: number): Promise<PartnerDto | null> {
        const id = await this.survivorOf(ctx, requestedId);
        const row = await (await this.baseQuery(ctx, await this.scopes.resolve(ctx)))
            .andWhere('"p"."id" = :id', { id })
            .getOne();
        return row ? (await this.hydrate(ctx, [row]))[0] : null;
    }

    // The caller just created this partner, so it is returned whatever its read scope shows.
    async getCreated(ctx: RequestContext, id: number): Promise<PartnerDto | null> {
        const row = await (await this.baseQuery(ctx, { all: true, administratorIds: [] }))
            .andWhere('"p"."id" = :id', { id })
            .getOne();
        return row ? (await this.hydrate(ctx, [row]))[0] : null;
    }

    async counterparties(
        ctx: RequestContext,
        partnerId: number,
        options:
            | {
                  take?: number | null;
                  skip?: number | null;
                  search?: string | null;
                  activeOnly?: boolean | null;
              }
            | null
            | undefined,
    ): Promise<{ items: PartnerCounterpartyDto[]; totalItems: number; contractCount: number }> {
        const partner = await this.get(ctx, partnerId);
        if (!partner) return { items: [], totalItems: 0, contractCount: 0 };
        const take = Math.min(clampTake(options?.take ?? undefined), PAGE_CEILING);
        const skip = clampSkip(options?.skip ?? undefined);
        const search = options?.search?.trim().slice(0, SEARCH_MAX) || undefined;
        const qb = (await this.openLinks(ctx)).andWhere('"l"."partnerId" = :partnerId', {
            partnerId: partner.id,
        });
        if (options?.activeOnly) qb.andWhere('c.isActive = true');
        if (search)
            qb.andWhere(
                '(c.shortName ILIKE :search OR c.legalName ILIKE :search OR c.inn ILIKE :search)',
                { search: `%${search.replace(/[\\%_]/g, '\\$&')}%` },
            );
        const totalItems = await qb.getCount();
        const links = await this.openLinks(ctx);
        const partnerLinks = (): typeof links =>
            links.clone().andWhere('"l"."partnerId" = :contractPartnerId', {
                contractPartnerId: partner.id,
            });
        if (take === 0) {
            const { total } = await activeContractCounts(partnerLinks, [], PAGE_CEILING);
            return { items: [], totalItems, contractCount: total };
        }
        const rows = await qb
            .select('c.id', 'counterpartyId')
            .addSelect('c.erpId', 'erpId')
            .addSelect('c.shortName', 'name')
            .addSelect('c.inn', 'inn')
            .addSelect('c.kpp', 'kpp')
            .addSelect('c.isActive', 'isActive')
            .addSelect(`to_char("l"."validFrom", 'YYYY-MM-DD')`, 'validFrom')
            .orderBy('c.shortName', 'ASC')
            .addOrderBy('c.id', 'ASC')
            .offset(skip)
            .limit(take)
            .getRawMany<PartnerCounterpartyDto>();
        const counts = await activeContractCounts(
            partnerLinks,
            rows.map(row => Number(row.counterpartyId)),
            PAGE_CEILING,
        );
        return {
            items: rows.map(row => ({
                ...row,
                contractCount: counts.byCounterparty.get(Number(row.counterpartyId)) ?? 0,
            })),
            totalItems,
            contractCount: counts.total,
        };
    }

    async visibleIds(ctx: RequestContext, ids: readonly number[]): Promise<number[]> {
        if (ids.length === 0) return [];
        const qb = (await this.baseQuery(ctx, await this.scopes.resolve(ctx)))
            .select('"p"."id"', 'id')
            .andWhere('"p"."id" IN (:...askedIds)', { askedIds: ids });
        const rows = await getRawManyBounded<{ id: number }>(qb, ids.length);
        return rows.map(row => Number(row.id));
    }

    // Open links of the given partners to the counterparties the caller may see, bounded and never truncated.
    async visibleLinks(
        ctx: RequestContext,
        partnerIds: readonly number[],
    ): Promise<Array<{ partnerId: number; counterpartyId: number }>> {
        if (partnerIds.length === 0) return [];
        const qb = (await this.openLinks(ctx))
            .andWhere('"l"."partnerId" IN (:...linkPartnerIds)', { linkPartnerIds: partnerIds })
            .select('"l"."partnerId"', 'partnerId')
            .addSelect('c.id', 'counterpartyId')
            .orderBy();
        const rows = await getRawManyBounded<{ partnerId: number; counterpartyId: number }>(
            qb,
            LINKS_CEILING,
        );
        return rows.map(row => ({
            partnerId: Number(row.partnerId),
            counterpartyId: Number(row.counterpartyId),
        }));
    }

    // Links are joined to the counterparties the caller may see; a count shows visible ones only.
    private async openLinks(ctx: RequestContext): Promise<SelectQueryBuilder<Counterparty>> {
        return (await this.counterpartyService.visibleFilteredQb(ctx, {}, true)).innerJoin(
            PartnerCounterparty,
            'l',
            '"l"."counterpartyId" = "c"."id" AND "l"."validTo" IS NULL',
        );
    }

    // Whom the caller may name responsible: themselves and the reporting subtree, everybody for the whole-company scope.
    async candidates(ctx: RequestContext): Promise<Array<{ id: string; name: string }>> {
        const scope = await this.scopes.resolve(ctx, true);
        return ctxQueryBounded<{ id: string; name: string }>(
            this.connection,
            ctx,
            `SELECT "id"::text AS id, trim(concat("firstName", ' ', "lastName")) AS name
            FROM "administrator" WHERE "deletedAt" IS NULL AND ($1::text[] IS NULL OR "id"::text = ANY($1::text[]))
            ORDER BY name, id`,
            [scope.all ? null : scope.administratorIds],
            CANDIDATE_CEILING,
        );
    }

    // A retired id answers with the partner it was merged into, following merges of merges.
    private async survivorOf(ctx: RequestContext, id: number): Promise<number> {
        const repo = this.connection.getRepository(ctx, Partner);
        let current = id;
        for (let hop = 0; hop < RETIRED_HOPS_MAX; hop++) {
            const row = await repo.findOne({
                where: { id: current },
                select: { id: true, retiredIntoPartnerId: true },
            });
            if (!row?.retiredIntoPartnerId) return current;
            current = row.retiredIntoPartnerId;
        }
        return current;
    }

    // Retired partners stay out of every list; they are reachable only through their id.
    private async baseQuery(
        ctx: RequestContext,
        scope: PartnerScope,
    ): Promise<SelectQueryBuilder<Partner>> {
        const qb = this.connection
            .getRepository(ctx, Partner)
            .createQueryBuilder('p')
            .where('"p"."retiredIntoPartnerId" IS NULL');
        if (scope.all) return qb;
        if (scope.linked) {
            const visible = await this.counterpartyService.visibleIdsSql(ctx, true);
            return qb.andWhere(linkedPartnerSql('"p"."id"', visible), visible?.params ?? {});
        }
        return scope.administratorIds.length
            ? qb.andWhere(`${partnerOwnerSql('"p"."id"')} IN (:...scopeIds)`, {
                  scopeIds: scope.administratorIds,
              })
            : qb.andWhere('1 = 0');
    }

    private async hydrate(ctx: RequestContext, rows: Partner[]): Promise<PartnerDto[]> {
        if (rows.length === 0) return [];
        const ids = rows.map(row => Number(row.id));
        const counts = await (await this.openLinks(ctx))
            .andWhere('"l"."partnerId" IN (:...ids)', { ids })
            .select('"l"."partnerId"', 'partnerId')
            .addSelect('count(*)', 'total')
            .groupBy('"l"."partnerId"')
            .orderBy()
            .limit(PAGE_CEILING)
            .getRawMany<{ partnerId: number; total: string }>();
        const ownerOf = await this.owners.ownersOf(ctx, ids);
        const responsible = [...ownerOf.values()].flatMap(owner => (owner ? [owner] : []));
        const names = await ctxQueryBounded<{ id: string; name: string }>(
            this.connection,
            ctx,
            `SELECT "id"::text AS id, trim(concat("firstName", ' ', "lastName")) AS name
            FROM "administrator" WHERE "id"::text = ANY($1)`,
            [responsible],
            PAGE_CEILING,
        );
        const { linked } = await this.scopes.resolve(ctx);
        const figures = linked ? new Map() : await this.figuresOf(ctx, ids);
        const countOf = new Map(counts.map(c => [c.partnerId, Number(c.total)]));
        const nameOf = new Map(names.map(n => [n.id, n.name]));
        return rows.map(row => ({
            id: Number(row.id),
            uuid: row.uuid,
            number: row.number,
            name: row.name,
            responsibleAdministratorId: linked ? null : (ownerOf.get(Number(row.id)) ?? null),
            responsibleName: linked
                ? null
                : (nameOf.get(ownerOf.get(Number(row.id)) ?? '') ?? null),
            status: row.status,
            // Partner-wide facts cover counterparties a linked caller cannot see.
            reviewReason: linked ? '' : row.reviewReason,
            reviewedAt: linked ? null : row.reviewedAt,
            reviewedById: linked ? null : row.reviewedById,
            creditLimitAmount: linked ? null : row.creditLimitAmount,
            creditTermDays: linked ? null : row.creditTermDays,
            priceTypeId: linked || row.priceTypeId === null ? null : String(row.priceTypeId),
            limitedView: Boolean(linked),
            counterpartyCount: countOf.get(Number(row.id)) ?? 0,
            createdAt: row.createdAt,
            ledgerCurrency: ctx.channel.defaultCurrencyCode,
            creditUsedMinor: figures.get(Number(row.id))?.used ?? null,
            turnover12mMinor: figures.get(Number(row.id))?.turnover ?? null,
            territories: figures.get(Number(row.id))?.territories ?? [],
        }));
    }

    // One batched read for the page; figures and territories stay behind their own rights.
    private async figuresOf(ctx: RequestContext, ids: number[]): Promise<Map<number, FigureRow>> {
        const money = canReadPartnerFigures(ctx);
        const places = canReadPartnerTerritories(ctx);
        if (!money && !places) return new Map();
        const visible = await this.counterpartyService.visibleIdsSql(ctx, true);
        const qb = this.connection
            .getRepository(ctx, Partner)
            .createQueryBuilder('p')
            .select('"p"."id"', 'id')
            .where('"p"."id" IN (:...figureIds)', { figureIds: ids })
            .setParameter(LEDGER_CODES_PARAM, currencyCodesOf(ctx.channel.defaultCurrencyCode));
        if (visible) qb.setParameters(visible.params);
        if (money) {
            qb.addSelect(creditUsedSql('"p"."id"', visible), 'used');
            qb.addSelect(turnover12mSql('"p"."id"', visible), 'turnover');
        }
        if (places) qb.addSelect(openTerritoriesJsonSql('"p"."id"'), 'territories');
        const rows = await getRawManyBounded<{
            id: number;
            used?: string | null;
            turnover?: string | null;
            territories?: Array<{ id: number; name: string }>;
        }>(qb, ids.length);
        return new Map(
            rows.map(r => [
                Number(r.id),
                {
                    used: r.used == null ? null : Number(r.used),
                    turnover: r.turnover == null ? null : Number(r.turnover),
                    territories: (r.territories ?? []).map(t => ({
                        id: String(t.id),
                        name: t.name,
                    })),
                },
            ]),
        );
    }
}
