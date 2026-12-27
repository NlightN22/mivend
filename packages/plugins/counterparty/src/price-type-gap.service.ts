import { Injectable } from '@nestjs/common';
import { ctxQuery, getPageAndCount } from 'shared';
import { PaginatedList, RequestContext, TransactionalConnection } from '@vendure/core';

import { partnerPriceTypeIdSql } from '@mivend/plugin-customer-pricing';

import { CounterpartyService } from './counterparty.service';
import { notActingProfileSql } from './acting-profile';

const MAX_TAKE = 100;

export const PORTAL_COUNTERPARTY_SQL = `EXISTS (SELECT 1 FROM customer cu WHERE cu."customFieldsCounterpartyid"::text = c.id::text AND ${notActingProfileSql('cu')})`;

export const UNRESOLVED_PRICE_TYPE_SQL = `NOT EXISTS (SELECT 1 FROM customer gcu WHERE gcu."customFieldsCounterpartyid"::text = c.id::text
    AND COALESCE(${partnerPriceTypeIdSql('gcu.id')},
        (SELECT cpt."priceTypeId" FROM customer_price_type cpt WHERE cpt."customerId"::varchar = gcu.id::varchar LIMIT 1)) IS NOT NULL)`;

export type PriceTypeGapReason = 'no-partner' | 'price-type-not-set';

export interface PriceTypeGapRow {
    id: string;
    shortName: string;
    legalName: string;
    inn: string | null;
    mainContractId: string | null;
    reason: PriceTypeGapReason;
}

// Mirrors partnerPriceTypeIdSql plus the ERP counterparty type: a portal counterparty that resolves no price type and is priced by the wholesale fallback.
@Injectable()
export class PriceTypeGapService {
    constructor(
        private connection: TransactionalConnection,
        private counterpartyService: CounterpartyService,
    ) {}

    async findPage(
        ctx: RequestContext,
        options?: { take?: number; skip?: number; search?: string },
    ): Promise<PaginatedList<PriceTypeGapRow>> {
        const qb = await this.counterpartyService.visibleFilteredQb(ctx, {}, true);
        qb.andWhere('c.isActive = true')
            .andWhere(PORTAL_COUNTERPARTY_SQL)
            .andWhere(UNRESOLVED_PRICE_TYPE_SQL);
        if (options?.search?.trim()) {
            qb.andWhere(
                '(c.shortName ILIKE :term OR c.legalName ILIKE :term OR c.inn ILIKE :term)',
                { term: `%${options.search.trim().replace(/[\\%_]/g, '\\$&')}%` },
            );
        }
        const { items: counterparties, totalItems } = await getPageAndCount(
            qb.orderBy('c.shortName', 'ASC').addOrderBy('c.id', 'ASC'),
            Math.min(options?.take ?? 25, MAX_TAKE),
            Math.max(options?.skip ?? 0, 0),
        );
        const ids = counterparties.map(c => c.id);
        const rows = ids.length
            ? await ctxQuery<Array<{ counterpartyId: number }>>(
                  this.connection,
                  ctx,
                  `SELECT "counterpartyId" FROM partner_counterparty WHERE "counterpartyId" = ANY($1::int[]) AND "validTo" IS NULL LIMIT $2`,
                  [ids, ids.length],
              )
            : [];
        const linked = new Set(rows.map(r => Number(r.counterpartyId)));
        const items = counterparties.map(c => ({
            id: String(c.id),
            shortName: c.shortName,
            legalName: c.legalName,
            inn: c.inn,
            mainContractId: c.mainContractId,
            reason: priceTypeGapReason(linked.has(Number(c.id))),
        }));
        return { items, totalItems };
    }
}

export function priceTypeGapReason(hasPartner: boolean): PriceTypeGapReason {
    return hasPartner ? 'price-type-not-set' : 'no-partner';
}
