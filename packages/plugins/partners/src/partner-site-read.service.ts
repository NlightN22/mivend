import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import {
    CounterpartyService,
    TradingPoint,
    noLocationSql,
    tradingPointDefects,
    type Counterparty,
} from '@mivend/plugin-counterparty';
import { clampSkip, clampTake, getRawManyBounded, type ListFilter } from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import { PartnerCounterparty } from './entities/partner-counterparty.entity';
import { PartnerSite } from './entities/partner-site.entity';
import { COUNTERPARTY_GROUP_NAME_SQL } from './partner-defect-sql';
import { applySiteFilter, asksForInactive } from './partner-site-list-query';
import { PartnerReadService } from './partner-read.service';
import { PartnerScopeService } from './partner-scope.service';
import type { PartnerSiteDto } from './types';

const PAGE_CEILING = 200;
const SEARCH_LIMIT = 20;

export type SiteRow = Omit<PartnerSiteDto, 'defects'>;
export type SiteQb = SelectQueryBuilder<Counterparty>;
type PageOptions = { take?: number | null; skip?: number | null } | null | undefined;

const OUTSIDE_PARTNER = { validFrom: 'NULL', origin: 'NULL', directlyLinked: 'false' };

// Sites are read through the counterparties the caller may see, the same rule as the partner's counterparty list.
@Injectable()
export class PartnerSiteReadService {
    constructor(
        private readonly partners: PartnerReadService,
        private readonly counterparties: CounterpartyService,
        private readonly scopes: PartnerScopeService,
    ) {}

    // Derived: the sites of the partner's current counterparties plus its open direct links, one row per site.
    async sitesOfPartner(
        ctx: RequestContext,
        partnerId: number,
        options: PageOptions,
    ): Promise<{ items: PartnerSiteDto[]; totalItems: number }> {
        const partner = await this.partners.get(ctx, partnerId);
        if (!partner) return { items: [], totalItems: 0 };
        const qb = this.membership(await this.siteQuery(ctx), partner.id)
            .andWhere('("pc"."id" IS NOT NULL OR "l"."id" IS NOT NULL)')
            .addSelect(
                `to_char(COALESCE("pc"."validFrom", "l"."validFrom"), 'YYYY-MM-DD')`,
                'validFrom',
            )
            .addSelect(
                `CASE WHEN "pc"."id" IS NULL THEN 'direct' ELSE 'counterparty' END`,
                'origin',
            )
            .addSelect('"l"."id" IS NOT NULL', 'directlyLinked');
        return this.page(qb, options);
    }

    // Sites without a usable address or coordinates, for the fix queue; active ones unless the filter asks otherwise.
    async defects(
        ctx: RequestContext,
        options: PageOptions & { filter?: ListFilter | null },
    ): Promise<{ items: PartnerSiteDto[]; totalItems: number }> {
        const qb = (await this.siteQuery(ctx)).andWhere(
            `(btrim("tp"."address") = '' OR ${noLocationSql('"tp".')})`,
        );
        if (!asksForInactive(options?.filter)) qb.andWhere('"tp"."isActive" = true');
        if (options?.filter) {
            const visible = await this.counterparties.visibleIdsSql(ctx, true);
            applySiteFilter(qb, options.filter, await this.scopes.resolve(ctx), visible);
        }
        return this.page(this.outsidePartner(qb), options);
    }

    // Link picker: sites by address or name among the visible counterparties, without the partner's own, at most SEARCH_LIMIT.
    async search(
        ctx: RequestContext,
        term: string,
        excludePartnerId?: number | null,
    ): Promise<PartnerSiteDto[]> {
        const text = term.trim().replace(/[\\%_]/g, c => `\\${c}`);
        if (!text) return [];
        const partner = excludePartnerId ? await this.partners.get(ctx, excludePartnerId) : null;
        let qb = (await this.siteQuery(ctx)).andWhere(
            `("tp"."address" ILIKE :term OR "tp"."name" ILIKE :term)`,
            { term: `%${text}%` },
        );
        if (partner) {
            qb = this.membership(qb, partner.id).andWhere('"pc"."id" IS NULL AND "l"."id" IS NULL');
        }
        const rows = await this.outsidePartner(qb)
            .orderBy('"tp"."name"', 'ASC')
            .addOrderBy('"tp"."id"', 'ASC')
            .limit(SEARCH_LIMIT)
            .getRawMany<SiteRow>();
        return rows.map(toSiteDto);
    }

    async ofCounterparty(ctx: RequestContext, counterpartyId: number): Promise<PartnerSiteDto[]> {
        const qb = (await this.siteQuery(ctx)).andWhere('"c"."id" = :counterpartyId', {
            counterpartyId,
        });
        const rows = await getRawManyBounded<SiteRow>(
            this.outsidePartner(qb).orderBy('"tp"."name"', 'ASC').addOrderBy('"tp"."id"', 'ASC'),
            PAGE_CEILING,
        );
        return rows.map(toSiteDto);
    }

    // At most one open row of each kind per site and partner, so the joins never multiply a site.
    private membership(qb: SiteQb, partnerId: number): SiteQb {
        return qb
            .leftJoin(
                PartnerCounterparty,
                'pc',
                '"pc"."counterpartyId" = "c"."id" AND "pc"."validTo" IS NULL AND "pc"."partnerId" = :partnerId',
                { partnerId },
            )
            .leftJoin(
                PartnerSite,
                'l',
                '"l"."siteId" = "tp"."id" AND "l"."validTo" IS NULL AND "l"."partnerId" = :partnerId',
            );
    }

    private outsidePartner(qb: SiteQb): SiteQb {
        for (const [alias, sql] of Object.entries(OUTSIDE_PARTNER)) qb.addSelect(sql, alias);
        return qb;
    }

    async siteQuery(ctx: RequestContext): Promise<SiteQb> {
        return (await this.counterparties.visibleFilteredQb(ctx, {}, true))
            .innerJoin(TradingPoint, 'tp', '"tp"."counterpartyId" = "c"."id"')
            .select('"tp"."id"', 'siteId')
            .addSelect('"tp"."uuid"', 'uuid')
            .addSelect('"tp"."number"', 'number')
            .addSelect('"tp"."name"', 'name')
            .addSelect('"tp"."counterpartyId"', 'counterpartyId')
            .addSelect('"c"."shortName"', 'counterpartyName')
            .addSelect(COUNTERPARTY_GROUP_NAME_SQL, 'groupName')
            .addSelect('"tp"."address"', 'address')
            .addSelect('"tp"."latitude"', 'latitude')
            .addSelect('"tp"."longitude"', 'longitude')
            .addSelect('"tp"."addressSource"', 'addressSource')
            .addSelect('"tp"."locationConfirmed"', 'locationConfirmed')
            .addSelect('"tp"."lastCheckedAt"', 'lastCheckedAt')
            .addSelect('"tp"."isActive"', 'isActive');
    }

    private async page(
        qb: SiteQb,
        options: PageOptions,
    ): Promise<{ items: PartnerSiteDto[]; totalItems: number }> {
        const counted = await qb
            .clone()
            .select('count(*)', 'total')
            .orderBy()
            .getRawOne<{ total: string }>();
        const totalItems = Number(counted?.total ?? 0);
        const take = Math.min(clampTake(options?.take ?? undefined), PAGE_CEILING);
        if (take === 0) return { items: [], totalItems };
        const rows = await qb
            .orderBy('"tp"."name"', 'ASC')
            .addOrderBy('"tp"."id"', 'ASC')
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getRawMany<SiteRow>();
        return {
            items: rows.map(toSiteDto),
            totalItems,
        };
    }
}

export function toSiteDto(row: SiteRow): PartnerSiteDto {
    return {
        ...row,
        siteId: Number(row.siteId),
        counterpartyId: Number(row.counterpartyId),
        defects: tradingPointDefects(row),
    };
}
