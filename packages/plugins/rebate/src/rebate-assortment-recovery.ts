import type { RequestContext } from '@vendure/core';

import { assortmentProgress, type AssortmentProgress } from './rebate-assortment';
import type { RebateBasis } from './rebate-basis';
import type { RebateFactPort } from './rebate-fact-source';
import { scopeOwnerOf } from './rebate-turnover-filter';
import type { RebateSettlementLinesService } from './rebate-settlement-lines.service';
import type { SalesLine } from './rebate-sales-lines';

// An item bought in the period (`bought`) stays bought when its net quantity, with the returned goods taken off, is above zero.
// Null: a quantity is unknown, so the result cannot be said.
export function boughtWithoutReturns(
    bought: boolean[],
    itemLines: SalesLine[][],
    returns: SalesLine[],
): boolean[] | null {
    const result: boolean[] = [];
    for (let i = 0; i < bought.length; i++) {
        if (!bought[i]) {
            result.push(false);
            continue;
        }
        const own = itemLines[i] ?? [];
        const products = new Set(own.map(l => l.productErpId));
        let net = 0;
        for (const line of own) {
            if (line.quantity === null) return null;
            net += line.quantity;
        }
        for (const line of returns) {
            if (!products.has(line.productErpId)) continue;
            if (line.quantity === null) return null;
            net += line.quantity;
        }
        result.push(net > 0);
    }
    return result;
}

// The item counts of the settled period recalculated without the returned goods; null when a source cannot say.
export async function assortmentWithoutReturns(
    facts: RebateFactPort,
    lines: RebateSettlementLinesService,
    ctx: RequestContext,
    basis: RebateBasis,
    period: { from: string; to: string },
    returns: SalesLine[],
): Promise<AssortmentProgress | null> {
    const terms = basis.assortment;
    if (!terms) return null;
    const factTo = basis.exitedOn && basis.exitedOn < period.to ? basis.exitedOn : period.to;
    const bought = await facts.boughtItems(
        ctx,
        basis.partnerUuid,
        period.from,
        factTo,
        terms.items,
        scopeOwnerOf(basis),
    );
    if (!bought) return null;
    const held = terms.items.filter((_, i) => bought[i]);
    const found = held.length ? await lines.itemLines(ctx, basis, period.from, factTo, held) : [];
    if (!found) return null;
    let next = 0;
    const itemLines = bought.map(b => (b ? found[next++] : []));
    const after = boughtWithoutReturns(bought, itemLines, returns);
    return after ? assortmentProgress(terms, after) : null;
}
