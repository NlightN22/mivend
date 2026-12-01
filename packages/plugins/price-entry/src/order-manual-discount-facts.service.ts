import { Injectable } from '@nestjs/common';
import { ID, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded, KEYSET_CEILING } from 'shared';

import { LineDiscountService } from './line-discount.service';
import { selectManualDiscounts } from './manual-discount-select';
import type { ManualDiscountFact } from './manual-discount-select';

export type { ManualDiscountFact } from './manual-discount-select';

// Server-internal facts for the external approval of a manual discount; the limit itself is decided elsewhere.
@Injectable()
export class OrderManualDiscountFactsService {
    constructor(
        private connection: TransactionalConnection,
        private lineDiscounts: LineDiscountService,
    ) {}

    // An order that comes from the ERP is not checked: no facts.
    async forOrder(ctx: RequestContext, orderId: ID): Promise<ManualDiscountFact[]> {
        const [origin] = await ctxQuery<Array<{ external: boolean }>>(
            this.connection,
            ctx,
            `SELECT (COALESCE("customFieldsIsexternal", false) OR "customFieldsErporderid" IS NOT NULL) AS external
               FROM "order" WHERE id = $1`,
            [orderId],
        );
        if (!origin || origin.external) return [];
        const discounts = await this.lineDiscounts.forOrderId(ctx, orderId);
        if (!discounts.some(d => d.manual)) return [];
        const judged = await this.lineDiscounts.limitApplies(ctx, orderId, discounts);
        const setterRows = await ctxQueryBounded<{ id: string; setter: string | null }>(
            this.connection,
            ctx,
            `SELECT id::text AS id, "customFieldsManualpricesettererpid" AS setter
               FROM order_line WHERE "orderId" = $1 AND "customFieldsManualunitprice" IS NOT NULL`,
            [orderId],
            KEYSET_CEILING,
        );
        const setters = new Map(setterRows.map(r => [r.id, r.setter]));
        return selectManualDiscounts(discounts, judged, setters);
    }
}
