import { Injectable } from '@nestjs/common';
import { ID, Order, OrderLine, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, findBounded, KEYSET_CEILING } from 'shared';

import { FloorPriceService } from './floor-price.service';
import { lineUnitPrice } from './floor-rule';
import { LineDiscountService } from './line-discount.service';

export type FloorStatus = 'ok' | 'below-floor' | 'no-floor';

export interface LineFloorFact {
    lineId: string;
    productVariantId: string;
    sku: string;
    quantity: number;
    unitPrice: number;
    referencePrice: number | null;
    floorPrice: number | null;
    purchasePrice: number | null;
    status: FloorStatus;
}

// Server-internal: carries the floor and the price, so it must never reach GraphQL or a finding.
@Injectable()
export class OrderFloorFactsService {
    constructor(
        private connection: TransactionalConnection,
        private floorPriceService: FloorPriceService,
        private lineDiscounts: LineDiscountService,
    ) {}

    // An order that comes from the ERP is not checked: no facts.
    async forOrder(ctx: RequestContext, orderId: ID): Promise<LineFloorFact[]> {
        const [origin] = await ctxQuery<Array<{ external: boolean }>>(
            this.connection,
            ctx,
            `SELECT (COALESCE("customFieldsIsexternal", false) OR "customFieldsErporderid" IS NOT NULL) AS external
               FROM "order" WHERE id = $1`,
            [orderId],
        );
        if (!origin || origin.external) return [];
        const lines = await findBounded(
            this.connection.getRepository(ctx, OrderLine),
            { where: { order: { id: orderId } as Order }, relations: ['productVariant'] },
            KEYSET_CEILING,
        );
        if (lines.length === 0) return [];
        const details = await this.floorPriceService.detailsForVariants(
            ctx,
            lines.map(l => String(l.productVariantId)),
        );
        const references = new Map(
            (await this.lineDiscounts.forOrderId(ctx, orderId)).map(d => [d.lineId, d.reference]),
        );
        return lines.map(line => {
            const variantId = String(line.productVariantId);
            const d = details.get(variantId);
            const unitPrice = lineUnitPrice(line);
            const floorPrice = d?.floorPrice ?? null;
            return {
                lineId: String(line.id),
                productVariantId: variantId,
                sku: line.productVariant.sku,
                quantity: line.quantity,
                unitPrice,
                referencePrice: references.get(String(line.id)) ?? null,
                floorPrice,
                purchasePrice: d?.purchasePrice ?? null,
                status:
                    floorPrice === null
                        ? 'no-floor'
                        : unitPrice < floorPrice
                          ? 'below-floor'
                          : 'ok',
            };
        });
    }
}
