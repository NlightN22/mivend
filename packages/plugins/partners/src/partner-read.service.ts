import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { PriceTypeAccessService } from '@mivend/plugin-access-control';
import { clampSkip, clampTake, ctxQuery, ctxQueryBounded } from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import { Partner } from './entities/partner.entity';
import { applyPartnerFilter, applyPartnerSort } from './partner-list-query';
import { assertFilterPriceTypesAllowed } from './partner-price-type-filter';
import { PartnerScopeService } from './partner-scope.service';
import type { PartnerCounterpartyDto, PartnerDto, PartnerListOptions, PartnerScope } from './types';

const PAGE_CEILING = 200;
const CANDIDATE_CEILING = 5_000;

// Reads inside the caller's partner scope; an invisible partner answers like a missing one.
@Injectable()
export class PartnerReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
        private readonly priceTypes: PriceTypeAccessService,
    ) {}

    async list(
        ctx: RequestContext,
        options: PartnerListOptions | null | undefined,
    ): Promise<{ items: PartnerDto[]; totalItems: number }> {
        const qb = this.baseQuery(ctx, await this.scopes.resolve(ctx));
        await assertFilterPriceTypesAllowed(ctx, this.priceTypes, options?.filter ?? undefined);
        applyPartnerFilter(qb, options?.filter ?? undefined);
        const totalItems = await qb.getCount();
        const take = clampTake(options?.take ?? undefined);
        if (take === 0) return { items: [], totalItems };
        applyPartnerSort(qb, options?.sort ?? undefined);
        const rows = await qb
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getMany();
        return { items: await this.hydrate(ctx, rows), totalItems };
    }

    async get(ctx: RequestContext, id: number): Promise<PartnerDto | null> {
        const row = await this.baseQuery(ctx, await this.scopes.resolve(ctx))
            .andWhere('"p"."id" = :id', { id })
            .getOne();
        return row ? (await this.hydrate(ctx, [row]))[0] : null;
    }

    async counterparties(
        ctx: RequestContext,
        partnerId: number,
        options: { take?: number | null; skip?: number | null } | null | undefined,
    ): Promise<{ items: PartnerCounterpartyDto[]; totalItems: number }> {
        if (!(await this.get(ctx, partnerId))) return { items: [], totalItems: 0 };
        const take = Math.min(clampTake(options?.take ?? undefined), PAGE_CEILING);
        const skip = clampSkip(options?.skip ?? undefined);
        const from = `FROM "partner_counterparty" "l" JOIN "counterparty" "c" ON "c"."id" = "l"."counterpartyId"
            WHERE "l"."partnerId" = $1 AND "l"."validTo" IS NULL`;
        const [{ total }] = await ctxQueryBounded<{ total: string }>(
            this.connection,
            ctx,
            `SELECT count(*) AS total ${from}`,
            [partnerId],
        );
        if (take === 0) return { items: [], totalItems: Number(total) };
        const rows = await ctxQuery<PartnerCounterpartyDto[]>(
            this.connection,
            ctx,
            `SELECT "c"."id" AS "counterpartyId", "c"."erpId", "c"."shortName" AS "name", "c"."inn", "c"."kpp",
                to_char("l"."validFrom", 'YYYY-MM-DD') AS "validFrom" ${from}
            ORDER BY "c"."shortName", "c"."id" LIMIT ${take} OFFSET ${skip}`,
            [partnerId],
        );
        return { items: rows, totalItems: Number(total) };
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

    private baseQuery(ctx: RequestContext, scope: PartnerScope): SelectQueryBuilder<Partner> {
        const qb = this.connection.getRepository(ctx, Partner).createQueryBuilder('p');
        if (scope.all) return qb;
        return scope.administratorIds.length
            ? qb.where('"p"."responsibleAdministratorId" IN (:...scopeIds)', {
                  scopeIds: scope.administratorIds,
              })
            : qb.where('1 = 0');
    }

    private async hydrate(ctx: RequestContext, rows: Partner[]): Promise<PartnerDto[]> {
        if (rows.length === 0) return [];
        const ids = rows.map(row => Number(row.id));
        const counts = await ctxQueryBounded<{ partnerId: number; total: string }>(
            this.connection,
            ctx,
            `SELECT "partnerId", count(*) AS total FROM "partner_counterparty"
            WHERE "partnerId" = ANY($1) AND "validTo" IS NULL GROUP BY "partnerId"`,
            [ids],
            PAGE_CEILING,
        );
        const responsible = rows.flatMap(row =>
            row.responsibleAdministratorId ? [row.responsibleAdministratorId] : [],
        );
        const names = await ctxQueryBounded<{ id: string; name: string }>(
            this.connection,
            ctx,
            `SELECT "id"::text AS id, trim(concat("firstName", ' ', "lastName")) AS name
            FROM "administrator" WHERE "id"::text = ANY($1)`,
            [responsible],
            PAGE_CEILING,
        );
        const countOf = new Map(counts.map(c => [c.partnerId, Number(c.total)]));
        const nameOf = new Map(names.map(n => [n.id, n.name]));
        return rows.map(row => ({
            id: Number(row.id),
            uuid: row.uuid,
            number: row.number,
            name: row.name,
            responsibleAdministratorId: row.responsibleAdministratorId,
            responsibleName: nameOf.get(row.responsibleAdministratorId ?? '') ?? null,
            segment: row.segment,
            relationshipType: row.relationshipType,
            defaultPriceType: row.defaultPriceType,
            counterpartyCount: countOf.get(Number(row.id)) ?? 0,
            createdAt: row.createdAt,
        }));
    }
}
