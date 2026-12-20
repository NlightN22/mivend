import { Injectable } from '@nestjs/common';
import { Order, OrderLine, RequestContext } from '@vendure/core';

import { LookupMemo } from './lookup-memo';
import { PriceResolutionService } from './price-resolution.service';
import { PriceTraceCollector, toLineTrace, type LineTrace } from './price-trace';

// Signed per unit, in the same tax terms as OrderLine.listPrice: negative is a markup; absent lines get no adjustment.
export type OrderDiscountState = Map<string, number>;

// Order-level share of the line: the promotion's per-unit adjustment times quantity, positive is a discount.
export interface OrderLineTrace extends LineTrace {
    orderDiscountShare: number;
}

interface CacheEntry {
    signature: string;
    state: Promise<OrderDiscountState>;
}

function hasManualPrice(line: OrderLine): boolean {
    return typeof line.customFields?.manualUnitPrice === 'number';
}

// One Vendure promotion test runs per line, so the whole-order state is computed once per order snapshot.
@Injectable()
export class OrderDiscountService {
    private cache = new WeakMap<Order, CacheEntry>();

    constructor(private priceResolution: PriceResolutionService) {}

    stateFor(ctx: RequestContext, order: Order): Promise<OrderDiscountState> {
        const lines = order.lines
            .map(l => `${String(l.id)}:${l.quantity}:${l.listPrice}:${hasManualPrice(l)}`)
            .join('|');
        // customer and contract pick the price type and the counterparty rules, so they belong to the snapshot.
        const signature = `${String(order.customerId)}:${String(order.customFields?.erpContractId)}|${lines}`;
        const cached = this.cache.get(order);
        if (cached?.signature === signature) return cached.state;
        const state = this.compute(ctx, order);
        this.cache.set(order, { signature, state });
        return state;
    }

    // Drops the cached state when something outside the order's own data changed the answer.
    forget(order: Order): void {
        this.cache.delete(order);
    }

    // The same pass the promotion runs, uncached, with the rules considered kept per line (decision trace).
    async traceFor(
        ctx: RequestContext,
        order: Order,
        memo?: LookupMemo,
    ): Promise<Map<string, OrderLineTrace>> {
        const traces = new Map<string, OrderLineTrace>();
        await this.compute(ctx, order, traces, memo);
        return traces;
    }

    private async compute(
        ctx: RequestContext,
        order: Order,
        traces?: Map<string, OrderLineTrace>,
        memo: LookupMemo = new LookupMemo(),
    ): Promise<OrderDiscountState> {
        const state: OrderDiscountState = new Map();
        await this.priceResolution.preload(ctx, order, memo);
        for (const line of order.lines) {
            if (hasManualPrice(line)) continue;
            const collector = traces ? new PriceTraceCollector() : undefined;
            const { customerPrice } = await this.priceResolution.resolve(
                ctx,
                String(line.productVariantId),
                { order, quantity: line.quantity, lineId: String(line.id) },
                { memo, trace: collector },
            );
            const lineTrace = collector && toLineTrace(collector, customerPrice);
            const perUnit =
                customerPrice !== null && customerPrice !== line.listPrice
                    ? line.listPrice - customerPrice
                    : 0;
            if (perUnit) state.set(String(line.id), perUnit);
            if (lineTrace) {
                traces?.set(String(line.id), {
                    ...lineTrace,
                    orderDiscountShare: perUnit * line.quantity,
                });
            }
        }
        return state;
    }
}
