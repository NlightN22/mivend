import { Injectable } from '@nestjs/common';
import { ID, Order, OrderLine, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, findBounded, KEYSET_CEILING } from 'shared';

import { CounterpartyService } from '@mivend/plugin-counterparty';

import { FloorPriceService } from './floor-price.service';
import { GrantFloorCoverageService } from './grant-floor-coverage.service';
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
        private grantCoverage: GrantFloorCoverageService,
        private counterparties: CounterpartyService,
    ) {}

    // An order that comes from the ERP is not checked: no facts.
    async forOrder(ctx: RequestContext, orderId: ID): Promise<LineFloorFact[]> {
        const [origin] = await ctxQuery<Array<{ external: boolean; customerId: number | null }>>(
            this.connection,
            ctx,
            `SELECT (COALESCE("customFieldsIsexternal", false) OR "customFieldsErporderid" IS NOT NULL) AS external,
                    "customerId"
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
        const covered = await this.approvedByGrants(
            ctx,
            origin.customerId,
            lines.map(l => String(l.productVariantId)),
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
                status: statusOf(floorPrice, unitPrice, covered.get(variantId)),
            };
        });
    }

    // A line under the floor is covered when a grant approved for this counterparty allows a price at or below the line's price.
    private async approvedByGrants(
        ctx: RequestContext,
        customerId: number | null,
        variantIds: string[],
    ): Promise<Map<string, number>> {
        const counterparty = customerId
            ? await this.counterparties.getForCustomer(ctx, customerId)
            : null;
        if (!counterparty) return new Map();
        return this.grantCoverage.approvedPrices(ctx, Number(counterparty.id), variantIds);
    }
}

function statusOf(
    floorPrice: number | null,
    unitPrice: number,
    grantPrice: number | undefined,
): FloorStatus {
    if (floorPrice !== null && unitPrice >= floorPrice) return 'ok';
    if (grantPrice !== undefined && unitPrice >= grantPrice) return 'ok';
    return floorPrice === null ? 'no-floor' : 'below-floor';
}
