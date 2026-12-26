import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { Order, RequestContext, TransactionalConnection } from '@vendure/core';

import { LookupMemo } from './lookup-memo';
import { OrderDiscountService } from './order-discount.service';
import { PriceResolutionService } from './price-resolution.service';
import type { TraceCandidate } from './price-trace';
import { QualifyingLinesService, hasSecuredQuantity } from './qualifying-lines';

const DRAFT_STATES = ['Draft', 'AddingItems'];

export interface LadderTraceLine {
    orderLineId: string;
    variantId: string;
    priceTypeCode: string | null;
    basePrice: number | null;
    percent: number | null;
    customerPrice: number | null;
    facets: string[];
    pieceWeightKg: number;
    orderedQuantity: number;
    securedQuantity: number | null;
    candidates: TraceCandidate[];
    truncated: boolean;
}

// What the live pricing pass sees for every line of a draft order: the inputs of the threshold check and each rule it weighed.
@Injectable()
export class OrderLineLadderTraceService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly orderDiscounts: OrderDiscountService,
        private readonly prices: PriceResolutionService,
        private readonly qualifying: QualifyingLinesService,
    ) {}

    async forOrder(ctx: RequestContext, orderId: ID): Promise<LadderTraceLine[]> {
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: orderId }, relations: ['lines'] });
        if (!order?.lines.length || !DRAFT_STATES.includes(order.state)) return [];
        const memo = new LookupMemo();
        const traces = await this.orderDiscounts.traceFor(ctx, order, memo);
        const secured = hasSecuredQuantity(order)
            ? new Map(
                  (await this.qualifying.forOrder(ctx, order, undefined, memo)).map(l => [
                      l.lineId,
                      l.quantity,
                  ]),
              )
            : new Map<string | null, number>();
        const rows: LadderTraceLine[] = [];
        for (const line of order.lines) {
            const variantId = String(line.productVariantId);
            const trace = traces.get(String(line.id));
            const { facetValues, weight } = await this.prices.getVariantFacetsAndWeight(
                ctx,
                variantId,
                memo,
            );
            rows.push({
                orderLineId: String(line.id),
                variantId,
                priceTypeCode: trace?.priceTypeCode ?? null,
                basePrice: trace?.basePrice ?? null,
                percent: trace?.percent ?? null,
                customerPrice: trace?.customerPrice ?? null,
                facets: facetValues.map(f => `${f.facetCode}:${f.valueCode}`),
                pieceWeightKg: weight,
                orderedQuantity: line.quantity,
                securedQuantity: secured.get(String(line.id)) ?? null,
                candidates: trace?.candidates ?? [],
                truncated: trace?.truncated ?? false,
            });
        }
        return rows;
    }
}
