import { Injectable } from '@nestjs/common';
import { Order, RequestContext } from '@vendure/core';
import { DemandLine, SecuredStockService, secureLines } from '@mivend/plugin-reservation';

import { LookupMemo, memoized } from './lookup-memo';

export interface QualifyingLine {
    lineId: string | null;
    variantId: string;
    ordered: number;
    // min(ordered, secured): the only quantity a threshold inside one order may count.
    quantity: number;
    // The pre-promotion line total of that quantity.
    amount: number;
}

// The line being priced, at its quantity after the change; it may not be in the order yet.
export interface PricedQuantity {
    variantId: string;
    quantity: number;
    lineId?: string;
}

interface Demand extends DemandLine {
    unitAmount: number;
}

// An ERP order is never repriced here and a cancelled one is gone, so neither has a secured quantity to show.
export function hasSecuredQuantity(order: Order): boolean {
    const fields = order.customFields as { isExternal?: boolean; erpOrderId?: string | null };
    return !fields?.isExternal && !fields?.erpOrderId && order.state !== 'Cancelled';
}

// The single source of the lines every threshold evaluator counts (docs/pricing.md "Qualifying quantity").
@Injectable()
export class QualifyingLinesService {
    constructor(private stock: SecuredStockService) {}

    async forOrder(
        ctx: RequestContext,
        order: Order,
        priced?: PricedQuantity,
        memo?: LookupMemo,
    ): Promise<QualifyingLine[]> {
        const demand = demandOf(order, priced);
        // Nothing of a zero quantity can be secured, so every catalog card outside the cart shares one read.
        const variantIds = [
            ...new Set(demand.filter(l => l.quantity > 0).map(l => l.variantId)),
        ].sort();
        const secured = variantIds.length
            ? secureLines(
                  await memoized(memo, `stk:${String(order.id)}:${variantIds.join(',')}`, () =>
                      this.stock.snapshot(ctx, order, variantIds),
                  ),
                  demand,
              )
            : demand.map(() => 0);
        return demand.map((line, i) => ({
            lineId: line.lineId,
            variantId: line.variantId,
            ordered: line.quantity,
            quantity: secured[i],
            amount: Math.round(line.unitAmount * secured[i]),
        }));
    }
}

function demandOf(order: Order, priced?: PricedQuantity): Demand[] {
    const lines: Demand[] = order.lines.map(l => ({
        lineId: l.id == null ? null : String(l.id),
        variantId: String(l.productVariantId),
        quantity: l.quantity,
        unitAmount: l.quantity ? (l.linePriceWithTax ?? 0) / l.quantity : 0,
    }));
    if (!priced) return lines;
    const same = lines.filter(l => l.variantId === priced.variantId);
    // Several lines of one variant and no line id: which one changes is unknown, so none is replaced.
    if (!priced.lineId && same.length > 1) return lines;
    const target = priced.lineId ? same.find(l => l.lineId === priced.lineId) : same[0];
    if (target) target.quantity = priced.quantity;
    else
        lines.push({
            lineId: null,
            variantId: priced.variantId,
            quantity: priced.quantity,
            unitAmount: 0,
        });
    return lines;
}
