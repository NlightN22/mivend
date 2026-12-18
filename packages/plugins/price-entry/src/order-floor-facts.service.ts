import { Injectable } from '@nestjs/common';
import { ID, Order, OrderLine, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, findBounded, KEYSET_CEILING } from 'shared';

import { CounterpartyService } from '@mivend/plugin-counterparty';

import { FloorPriceService, type VariantFloorDetails } from './floor-price.service';
import { GrantFloorCoverageService } from './grant-floor-coverage.service';
import { floorStatus, lineUnitPrice, type FloorStatus } from './floor-rule';
import { LineDiscountService } from './line-discount.service';

export type { FloorStatus };

export interface LineFloorFact {
    lineId: string;
    productVariantId: string;
    sku: string;
    quantity: number;
    unitPrice: number;
    referencePrice: number | null;
    manual: boolean;
    floorPrice: number | null;
    purchasePrice: number | null;
    rebateReserve: number;
    rebateRefs: VariantFloorDetails['rebateRefs'];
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
        const counterparty = origin.customerId
            ? await this.counterparties.getForCustomer(ctx, origin.customerId)
            : null;
        const details = await this.floorPriceService.detailsForVariants(
            ctx,
            lines.map(l => String(l.productVariantId)),
            counterparty ? [Number(counterparty.id)] : [],
        );
        const discounts = new Map(
            (await this.lineDiscounts.forOrderId(ctx, orderId)).map(d => [d.lineId, d]),
        );
        const covered = counterparty
            ? await this.grantCoverage.approvedPrices(
                  ctx,
                  Number(counterparty.id),
                  lines.map(l => String(l.productVariantId)),
              )
            : new Map<string, number>();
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
                referencePrice: discounts.get(String(line.id))?.reference ?? null,
                manual: discounts.get(String(line.id))?.manual ?? false,
                floorPrice,
                purchasePrice: d?.purchasePrice ?? null,
                rebateReserve: d?.rebateReserve ?? 0,
                rebateRefs: d?.rebateRefs ?? [],
                status: floorStatus(floorPrice, unitPrice, covered.get(variantId)),
            };
        });
    }
}
