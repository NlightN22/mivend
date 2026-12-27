import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { clampSkip, clampTake, ctxQueryBounded, partnerOwnerSql } from 'shared';

import { applySiteFilter, applySiteSort } from './partner-site-list-query';
import { PartnerReadService } from './partner-read.service';
import { PartnerScopeService } from './partner-scope.service';
import { PartnerSiteReadService, toSiteDto, type SiteRow } from './partner-site-read.service';
import type { SiteListOptions, SiteRegistryItemDto } from './types';

const PAGE_CEILING = 200;
const PARTNER_ROW_CEILING = 5_000;

interface PartnerRow {
    siteId: number;
    id: number;
    number: string;
    name: string;
}

// The registry of every site the caller sees through its counterparties; partners shown are inside the partner scope.
@Injectable()
export class PartnerSiteRegistryService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly sites: PartnerSiteReadService,
        private readonly scopes: PartnerScopeService,
        private readonly reads: PartnerReadService,
        private readonly counterparties: CounterpartyService,
    ) {}

    async list(
        ctx: RequestContext,
        options: SiteListOptions | null | undefined,
    ): Promise<{ items: SiteRegistryItemDto[]; totalItems: number }> {
        const scope = await this.scopes.resolve(ctx);
        const qb = await this.sites.siteQuery(ctx);
        const visible = scope.linked ? await this.counterparties.visibleIdsSql(ctx, true) : null;
        applySiteFilter(qb, options?.filter ?? undefined, scope, visible);
        const counted = await qb
            .clone()
            .select('count(*)', 'total')
            .orderBy()
            .getRawOne<{ total: string }>();
        const totalItems = Number(counted?.total ?? 0);
        const take = Math.min(clampTake(options?.take ?? undefined), PAGE_CEILING);
        if (take === 0) return { items: [], totalItems };
        applySiteSort(qb, options?.sort ?? { name: 'ASC' }, scope);
        const rows = await qb
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getRawMany<SiteRow>();
        const partners = await this.partnersOf(
            ctx,
            rows,
            scope.all || scope.linked ? null : scope.administratorIds,
        );
        if (scope.linked) await this.keepVisible(ctx, partners);
        return {
            items: rows.map(row => ({
                ...toSiteDto(row),
                partners: partners.get(Number(row.siteId)) ?? [],
            })),
            totalItems,
        };
    }

    // A direct site link can name a partner with no counterparty the linked caller sees.
    private async keepVisible(
        ctx: RequestContext,
        bySite: Map<number, SiteRegistryItemDto['partners']>,
    ): Promise<void> {
        const ids = [...new Set([...bySite.values()].flatMap(list => list.map(p => p.id)))];
        const shown = new Set(await this.reads.visibleIds(ctx, ids));
        for (const [site, list] of bySite)
            bySite.set(
                site,
                list.filter(p => shown.has(p.id)),
            );
    }

    private async partnersOf(
        ctx: RequestContext,
        rows: SiteRow[],
        administratorIds: string[] | null,
    ): Promise<Map<number, SiteRegistryItemDto['partners']>> {
        const found = rows.length
            ? await ctxQueryBounded<PartnerRow>(
                  this.connection,
                  ctx,
                  `SELECT s."siteId", "pp"."id", "pp"."number", "pp"."name"
                FROM unnest($1::int[], $2::int[]) AS s("siteId", "counterpartyId")
                JOIN "partner_counterparty" "pc" ON "pc"."counterpartyId" = s."counterpartyId"
                  AND "pc"."counterpartyId" = ANY($2::int[]) AND "pc"."validTo" IS NULL
                JOIN "partner" "pp" ON "pp"."id" = "pc"."partnerId" AND "pp"."retiredIntoPartnerId" IS NULL
                  AND ($3::text[] IS NULL OR ${partnerOwnerSql('"pp"."id"')} = ANY($3::text[]))
                UNION
                SELECT "ps"."siteId", "pp"."id", "pp"."number", "pp"."name"
                FROM "partner_site" "ps"
                JOIN "partner" "pp" ON "pp"."id" = "ps"."partnerId" AND "pp"."retiredIntoPartnerId" IS NULL
                  AND ($3::text[] IS NULL OR ${partnerOwnerSql('"pp"."id"')} = ANY($3::text[]))
                WHERE "ps"."siteId" = ANY($1::int[]) AND "ps"."validTo" IS NULL
                ORDER BY "name", "id"`,
                  [
                      rows.map(r => Number(r.siteId)),
                      rows.map(r => Number(r.counterpartyId)),
                      administratorIds,
                  ],
                  PARTNER_ROW_CEILING,
              )
            : [];
        const bySite = new Map<number, SiteRegistryItemDto['partners']>();
        for (const row of found) {
            const list = bySite.get(Number(row.siteId)) ?? [];
            list.push({ id: Number(row.id), number: row.number, name: row.name });
            bySite.set(Number(row.siteId), list);
        }
        return bySite;
    }
}
