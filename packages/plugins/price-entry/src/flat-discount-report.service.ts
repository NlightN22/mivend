import { Injectable } from '@nestjs/common';
import { PaginatedList, RequestContext, TransactionalConnection } from '@vendure/core';
import { clampSkip, clampTake, ctxQuery } from 'shared';
import { CounterpartyService, loadLastOrderDates } from '@mivend/plugin-counterparty';
import { PriceTypeAccessService } from '@mivend/plugin-access-control';

import { DiscountSetup } from './discount-setup.entity';
import { partnerKey, flatRows, type FlatReportScope } from './flat-discount-report.query';
import type {
    FlatDiscountLine,
    FlatDiscountPartnerRow,
    FlatDiscountReportOptions,
} from './flat-discount-report.types';

const MAX_LINES_PER_PARTNER = 50;

interface RawPartner {
    partnerKey: string;
    partnerNumber: string | null;
    partnerName: string | null;
    counterpartyCount: string;
    discountCount: string;
    maxPercent: number;
}

interface RawLine {
    partnerKey: string;
    setupId: number;
    documentNumber: string;
    counterpartyId: number;
    counterpartyName: string;
    percent: number;
    validFrom: Date;
    allProducts: boolean;
}

const latest = (a: Date | null, b: Date | null): Date | null => (!a ? b : !b || a > b ? a : b);

@Injectable()
export class FlatDiscountReportService {
    constructor(
        private connection: TransactionalConnection,
        private counterparties: CounterpartyService,
        private priceTypeAccess: PriceTypeAccessService,
    ) {}

    async findVisible(
        ctx: RequestContext,
        options: FlatDiscountReportOptions = {},
        withPartners = false,
    ): Promise<PaginatedList<FlatDiscountPartnerRow>> {
        const scope: FlatReportScope = {
            now: new Date(),
            visible: await this.counterparties.visibleErpIdsSql(ctx, true),
            allowedPriceTypeCodes: await this.priceTypeAccess.allowedCodes(ctx),
            partners: withPartners,
            search: options.search,
            filter: options.filter,
        };
        const PARTNER_KEY = partnerKey(withPartners);
        const base = (): ReturnType<typeof flatRows> =>
            flatRows(
                this.connection.getRepository(ctx, DiscountSetup).createQueryBuilder('s'),
                scope,
            );

        const total = await base()
            .select(`COUNT(DISTINCT ${PARTNER_KEY})`, 'total')
            .getRawOne<{ total: string }>();
        const totalItems = Number(total?.total ?? 0);
        const take = clampTake(options.take ?? undefined);
        if (take === 0 || totalItems === 0) return { items: [], totalItems };

        const partnerRows = await base()
            .select(`${PARTNER_KEY}`, 'partnerKey')
            .addSelect(withPartners ? 'MAX(p."number")' : 'NULL', 'partnerNumber')
            .addSelect(withPartners ? 'MAX(p."name")' : 'NULL', 'partnerName')
            .addSelect('COUNT(DISTINCT c."id")', 'counterpartyCount')
            .addSelect(`COUNT(DISTINCT (s."id" || ':' || c."id"))`, 'discountCount')
            .addSelect('MAX(s."percent")', 'maxPercent')
            .groupBy(PARTNER_KEY)
            .orderBy('MAX(s."percent")', 'DESC')
            .addOrderBy(withPartners ? 'MAX(p."name")' : PARTNER_KEY, 'ASC', 'NULLS LAST')
            .addOrderBy(PARTNER_KEY, 'ASC')
            .offset(clampSkip(options.skip ?? undefined))
            .limit(take)
            .getRawMany<RawPartner>();

        const lines = await this.lines(
            ctx,
            base,
            PARTNER_KEY,
            partnerRows.map(p => Number(p.partnerKey)),
        );
        const orders = await loadLastOrderDates(this.connection, ctx, [
            ...new Set([...lines.values()].flat().map(l => String(l.counterpartyId))),
        ]);
        const items = partnerRows.map(p => {
            const own = (lines.get(Number(p.partnerKey)) ?? []).map(
                (l): FlatDiscountLine => ({
                    setupId: String(l.setupId),
                    documentNumber: l.documentNumber,
                    source: 'erp-setup',
                    counterpartyId: String(l.counterpartyId),
                    counterpartyName: l.counterpartyName,
                    percent: Number(l.percent),
                    validFrom: l.validFrom,
                    allProducts: l.allProducts,
                    lastOrderAt: orders.get(String(l.counterpartyId)) ?? null,
                }),
            );
            return {
                partnerId: Number(p.partnerKey) === 0 ? null : p.partnerKey,
                partnerNumber: p.partnerNumber,
                partnerName: p.partnerName,
                counterpartyCount: Number(p.counterpartyCount),
                discountCount: Number(p.discountCount),
                maxPercent: Number(p.maxPercent),
                lastOrderAt: own.reduce<Date | null>((acc, l) => latest(acc, l.lastOrderAt), null),
                lines: own,
            };
        });
        return { items, totalItems };
    }

    // The first lines of each page partner: one window query for the whole page, never one per partner.
    private async lines(
        ctx: RequestContext,
        base: () => ReturnType<typeof flatRows>,
        PARTNER_KEY: string,
        partnerKeys: number[],
    ): Promise<Map<number, RawLine[]>> {
        const result = new Map<number, RawLine[]>();
        const inner = base()
            .distinct(true)
            .select(PARTNER_KEY, 'partnerKey')
            .addSelect('s."id"', 'setupId')
            .addSelect('s."documentNumber"', 'documentNumber')
            .addSelect('c."id"', 'counterpartyId')
            .addSelect(
                `COALESCE(NULLIF(c."shortName", ''), NULLIF(c."legalName", ''), c."erpId")`,
                'counterpartyName',
            )
            .addSelect('s."percent"', 'percent')
            .addSelect('s."validFrom"', 'validFrom')
            .addSelect('s."allProducts"', 'allProducts')
            .andWhere(`${PARTNER_KEY} IN (:...frPartners)`, { frPartners: partnerKeys });
        const [sql, params] = inner.getQueryAndParameters();
        const n = params.length;
        const rows = await ctxQuery<RawLine[]>(
            this.connection,
            ctx,
            `SELECT y.* FROM (SELECT x.*, ROW_NUMBER() OVER (PARTITION BY x."partnerKey"
                ORDER BY x."percent" DESC, x."counterpartyName", x."documentNumber") AS "rn"
               FROM (${sql}) x) y WHERE y."rn" <= $${n + 1}
             ORDER BY y."partnerKey", y."rn" LIMIT $${n + 2}`,
            [...params, MAX_LINES_PER_PARTNER, MAX_LINES_PER_PARTNER * partnerKeys.length],
        );
        for (const r of rows) {
            const key = Number(r.partnerKey);
            const list = result.get(key) ?? [];
            list.push(r);
            result.set(key, list);
        }
        return result;
    }
}
