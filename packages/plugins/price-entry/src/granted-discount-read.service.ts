import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, toAlphaCurrency } from 'shared';

import {
    groupGrantedDiscounts,
    type GrantedDiscountFactRow,
    type GrantedDiscountShipment,
} from './granted-discount-shipments';

export const MAX_GRANTED_DISCOUNT_FACTS_PER_ORDER = 500;
const MAX_INT4 = 2_147_483_647;

interface FactRow {
    documentErpId: string;
    documentNumber: string;
    documentDate: Date | null;
    currency: string | null;
    productErpId: string;
    productId: string | number | null;
    productName: string | null;
    sku: string | null;
    discountAmount: number;
}

// The order is the caller's own (the core shop `order(id)` rule: its customer is the signed-in user) and the fact
// belongs to the order's counterparty; condition and rule fields are never selected. Only shipments reflected in accounting count.
const FACTS_SQL = `
    SELECT d."erpId" AS "documentErpId", d.number AS "documentNumber", d.date AS "documentDate", d.currency,
           g."productErpId", p.id AS "productId", pt.name AS "productName", v.sku, g."discountAmount"
      FROM "order" o
      JOIN customer cu ON cu.id = o."customerId"
      JOIN counterparty cp ON cp.id::text = COALESCE(o."customFieldsCounterpartyid", cu."customFieldsCounterpartyid")::text
      JOIN granted_discount g ON g."orderEntityId" = o."customFieldsErporderid"
                             AND g."counterpartyErpId" = cp."erpId" AND NOT g."isDeleted"
      JOIN erp_sales_document d ON d."erpId" = g."sourceDocumentId" AND d.kind = 'goods-and-services-sale'
                               AND d.posted AND NOT d."deletionMarked" AND NOT d."isDeleted"
      LEFT JOIN product p ON p."customFieldsExternalid" = g."productErpId" AND p."deletedAt" IS NULL
      LEFT JOIN LATERAL (SELECT t.name FROM product_translation t WHERE t."baseId" = p.id
                          ORDER BY (t."languageCode" = $3) DESC, t.id LIMIT 1) pt ON true
      LEFT JOIN LATERAL (SELECT x.sku FROM product_variant x WHERE x."productId" = p.id AND x."deletedAt" IS NULL
                          ORDER BY x.id LIMIT 1) v ON true
     WHERE o.id = $1::int AND cu."userId" = $2::int AND o."customFieldsErporderid" IS NOT NULL
     ORDER BY d.date NULLS LAST, d.number, d.id, g.id`;

@Injectable()
export class GrantedDiscountReadService {
    constructor(private readonly connection: TransactionalConnection) {}

    // An unknown order and another customer's order both answer an empty list, as the core `order(id)` answers null.
    async forOrder(ctx: RequestContext, orderId: ID): Promise<GrantedDiscountShipment[]> {
        const id = String(orderId);
        if (!/^[1-9][0-9]{0,9}$/.test(id) || Number(id) > MAX_INT4) return [];
        if (!ctx.activeUserId || !/^[1-9][0-9]{0,9}$/.test(String(ctx.activeUserId))) return [];
        const rows = await ctxQueryBounded<FactRow>(
            this.connection,
            ctx,
            FACTS_SQL,
            [id, String(ctx.activeUserId), ctx.languageCode],
            MAX_GRANTED_DISCOUNT_FACTS_PER_ORDER,
        );
        return groupGrantedDiscounts(rows.map(toFact));
    }
}

function toFact(row: FactRow): GrantedDiscountFactRow {
    return {
        documentErpId: row.documentErpId,
        documentNumber: row.documentNumber,
        documentDate: row.documentDate === null ? null : new Date(row.documentDate),
        currencyCode: row.currency === null ? null : toAlphaCurrency(row.currency),
        productErpId: row.productErpId,
        productId: row.productId === null ? null : String(row.productId),
        productName: row.productName,
        sku: row.sku,
        discountAmount: Number(row.discountAmount),
    };
}
