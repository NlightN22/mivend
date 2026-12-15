import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { clampSkip, clampTake, ctxQuery } from 'shared';

export interface SettlementLineItem {
    documentId: string;
    documentNumber: string | null;
    documentType: string;
    documentDate: string;
    baseDocumentId: string | null;
    productErpId: string;
    productName: string | null;
    productSku: string | null;
    quantity: string | null;
    baseAmount: number;
    rebateAmount: number;
}

export interface SettlementLinePage {
    items: SettlementLineItem[];
    totalItems: number;
}

const NAME = `(SELECT t.name FROM product_translation t WHERE t."baseId" = p.id ORDER BY (t."languageCode" = 'ru') DESC, t.id LIMIT 1)`;
const SKU = `(SELECT v.sku FROM product_variant v WHERE v."productId" = p.id AND v."deletedAt" IS NULL ORDER BY v.id LIMIT 1)`;

// One page of the breakdown: sets reach 100 000 lines, so nothing here reads them all.
@Injectable()
export class RebateSettlementLinesReadService {
    constructor(private readonly connection: TransactionalConnection) {}

    async page(
        ctx: RequestContext,
        settlementUuid: string,
        take?: number,
        skip?: number,
    ): Promise<SettlementLinePage> {
        const limit = clampTake(take);
        const [count] = await ctxQuery<Array<{ total: number }>>(
            this.connection,
            ctx,
            `SELECT count(*)::int AS total FROM rebate_settlement_line WHERE "settlementUuid" = $1`,
            [settlementUuid],
        );
        if (limit === 0) return { items: [], totalItems: count.total };
        const rows = await ctxQuery<
            Array<
                Omit<SettlementLineItem, 'baseAmount' | 'rebateAmount'> & {
                    baseAmount: string;
                    rebateAmount: string;
                }
            >
        >(
            this.connection,
            ctx,
            `SELECT l."documentId", l."documentNumber", l."documentType", l."documentDate"::text AS "documentDate",
                    l."baseDocumentId", l."productErpId", ${NAME} AS "productName", ${SKU} AS "productSku",
                    l.quantity::text AS quantity, l."baseAmount"::text AS "baseAmount", l."rebateAmount"::text AS "rebateAmount"
               FROM rebate_settlement_line l
               LEFT JOIN product p ON p."customFieldsExternalid" = l."productErpId"
              WHERE l."settlementUuid" = $1 ORDER BY l.id LIMIT $2 OFFSET $3`,
            [settlementUuid, limit, clampSkip(skip)],
        );
        return {
            totalItems: count.total,
            items: rows.map(r => ({
                ...r,
                baseAmount: Number(r.baseAmount),
                rebateAmount: Number(r.rebateAmount),
            })),
        };
    }
}
