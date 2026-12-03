import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

export interface PurchasePeriod {
    code: string;
    from: Date;
}

export interface ProductPurchases {
    productErpId: string;
    period: string;
    quantity: number;
    amountMinor: number;
}

interface PurchaseRow {
    productId: string;
    period: string;
    quantity: number | string;
    amountMinor: number | string;
}

const SALE_KIND = 'goods-and-services-sale';
const RETURN_KIND = 'customer-goods-return';

// Quantity is in base units (quantity * coefficient, the order-card rule); money is the VAT-inclusive line amount, as the order card counts it.
// Posted, not deletion-marked, not deleted documents of RUB only; returns of the same client and product are subtracted.
const PURCHASES_SQL = `
    SELECT l."productId" AS "productId", p.code AS period,
           SUM(CASE WHEN d.kind = '${RETURN_KIND}' THEN -1 ELSE 1 END
               * COALESCE(l.quantity, 0) * COALESCE(NULLIF(l.coefficient, 0), 1)) AS quantity,
           SUM(CASE WHEN d.kind = '${RETURN_KIND}' THEN -1 ELSE 1 END
               * (COALESCE(l."amountMinor", 0)
                  + CASE WHEN d."amountIncludesVat" = false THEN COALESCE(l."vatAmountMinor", 0) ELSE 0 END)) AS "amountMinor"
      FROM erp_sales_document d
      INNER JOIN erp_sales_document_line l ON l."documentId" = d.id AND l.part = 'goods'
      INNER JOIN unnest($3::text[], $4::timestamptz[]) AS p(code, "from") ON d.date >= p."from"
     WHERE d."counterpartyId" = $1
       AND d.kind IN ('${SALE_KIND}', '${RETURN_KIND}')
       AND d.posted AND NOT d."deletionMarked" AND NOT d."isDeleted"
       AND d.date < $5
       AND (upper(d.currency) IN ('RUB', '643')
            OR d.currency IN (SELECT "entityId" FROM currency_record WHERE code = 'RUB'))
       AND l."productId" = ANY($2::text[])
     GROUP BY l."productId", p.code`;

@Injectable()
export class ClientProductPurchasesService {
    constructor(private readonly connection: TransactionalConnection) {}

    // One bounded query for every product and period; periods share the exclusive end.
    async forProducts(
        ctx: RequestContext,
        counterpartyErpId: string,
        productErpIds: string[],
        periods: PurchasePeriod[],
        to: Date,
        timeoutMs: number,
    ): Promise<ProductPurchases[]> {
        if (productErpIds.length === 0 || periods.length === 0) return [];
        const params = [
            counterpartyErpId,
            productErpIds,
            periods.map(p => p.code),
            periods.map(p => p.from),
            to,
        ];
        // Own transaction or a savepoint of the caller's: a failed statement is rolled back with its SET LOCAL, a good one restores the timeout.
        const rows = await this.connection.withTransaction(ctx, async txCtx => {
            const [{ previous }] = await ctxQuery<Array<{ previous: string }>>(
                this.connection,
                txCtx,
                "select current_setting('statement_timeout') as previous",
            );
            const setTimeout = (value: string): Promise<unknown> =>
                ctxQuery(
                    this.connection,
                    txCtx,
                    "select set_config('statement_timeout', $1, true)",
                    [value],
                );
            await setTimeout(`${timeoutMs}ms`);
            const found = await ctxQueryBounded<PurchaseRow>(
                this.connection,
                txCtx,
                PURCHASES_SQL,
                params,
            );
            await setTimeout(previous);
            return found;
        });
        return rows.map(r => ({
            productErpId: r.productId,
            period: r.period,
            quantity: Number(r.quantity),
            amountMinor: Number(r.amountMinor),
        }));
    }
}
