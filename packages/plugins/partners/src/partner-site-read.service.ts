import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import {
    CounterpartyService,
    TradingPoint,
    noLocationSql,
    tradingPointDefects,
    type Counterparty,
} from '@mivend/plugin-counterparty';
import { clampSkip, clampTake } from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import { PartnerSite } from './entities/partner-site.entity';
import { PartnerReadService } from './partner-read.service';
import type { PartnerSiteDto } from './types';

const PAGE_CEILING = 200;
const SEARCH_LIMIT = 20;

type SiteRow = Omit<PartnerSiteDto, 'defects'>;
type PageOptions = { take?: number | null; skip?: number | null } | null | undefined;

// Sites are read through the counterparties the caller may see, the same rule as the partner's counterparty list.
@Injectable()
export class PartnerSiteReadService {
    constructor(
        private readonly partners: PartnerReadService,
        private readonly counterparties: CounterpartyService,
    ) {}

    async sitesOfPartner(
        ctx: RequestContext,
        partnerId: number,
        options: PageOptions,
    ): Promise<{ items: PartnerSiteDto[]; totalItems: number }> {
        const partner = await this.partners.get(ctx, partnerId);
        if (!partner) return { items: [], totalItems: 0 };
        const qb = (await this.siteQuery(ctx))
            .innerJoin(
                PartnerSite,
                'l',
                '"l"."siteId" = "tp"."id" AND "l"."validTo" IS NULL AND "l"."partnerId" = :partnerId',
                { partnerId: partner.id },
            )
            .addSelect(`to_char("l"."validFrom", 'YYYY-MM-DD')`, 'validFrom');
        return this.page(qb, options);
    }

    // Sites without a usable address or coordinates, for the fix queue; defects are shown, never hidden.
    async defects(
        ctx: RequestContext,
        options: PageOptions,
    ): Promise<{ items: PartnerSiteDto[]; totalItems: number }> {
        const qb = (await this.siteQuery(ctx))
            .andWhere(`(btrim("tp"."address") = '' OR ${noLocationSql('"tp".')})`)
            .addSelect('NULL', 'validFrom');
        return this.page(qb, options);
    }

    // Link picker: sites by address or name among the visible counterparties, at most SEARCH_LIMIT.
    async search(ctx: RequestContext, term: string): Promise<PartnerSiteDto[]> {
        const text = term.trim().replace(/[\\%_]/g, c => `\\${c}`);
        if (!text) return [];
        const rows = await (
            await this.siteQuery(ctx)
        )
            .andWhere(`("tp"."address" ILIKE :term OR "tp"."name" ILIKE :term)`, {
                term: `%${text}%`,
            })
            .addSelect('NULL', 'validFrom')
            .orderBy('"tp"."name"', 'ASC')
            .addOrderBy('"tp"."id"', 'ASC')
            .limit(SEARCH_LIMIT)
            .getRawMany<SiteRow>();
        return rows.map(row => ({
            ...row,
            siteId: Number(row.siteId),
            counterpartyId: Number(row.counterpartyId),
            defects: tradingPointDefects(row),
        }));
    }

    private async siteQuery(ctx: RequestContext): Promise<SelectQueryBuilder<Counterparty>> {
        return (await this.counterparties.visibleFilteredQb(ctx, {}))
            .innerJoin(TradingPoint, 'tp', '"tp"."counterpartyId" = "c"."id"')
            .select('"tp"."id"', 'siteId')
            .addSelect('"tp"."uuid"', 'uuid')
            .addSelect('"tp"."number"', 'number')
            .addSelect('"tp"."name"', 'name')
            .addSelect('"tp"."counterpartyId"', 'counterpartyId')
            .addSelect('"c"."shortName"', 'counterpartyName')
            .addSelect('"tp"."address"', 'address')
            .addSelect('"tp"."latitude"', 'latitude')
            .addSelect('"tp"."longitude"', 'longitude')
            .addSelect('"tp"."addressSource"', 'addressSource')
            .addSelect('"tp"."locationConfirmed"', 'locationConfirmed')
            .addSelect('"tp"."lastCheckedAt"', 'lastCheckedAt')
            .addSelect('"tp"."isActive"', 'isActive');
    }

    private async page(
        qb: SelectQueryBuilder<Counterparty>,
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
            items: rows.map(row => ({
                ...row,
                siteId: Number(row.siteId),
                counterpartyId: Number(row.counterpartyId),
                defects: tradingPointDefects(row),
            })),
            totalItems,
        };
    }
}
