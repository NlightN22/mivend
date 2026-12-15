import type { RequestContext } from '@vendure/core';

import {
    assortmentProgress,
    type AssortmentProgress,
    type AssortmentTerms,
} from './rebate-assortment';
import type { RebateFactPort, RebateTurnover } from './rebate-fact-source';
import { periodOf, type SettlementInterval, type SettlementPeriod } from './rebate-periods';
import type { RebateScaleStep } from './rebate-scale';
import type { RebateScopeOwner } from './rebate-turnover-filter';

export interface MeasuredDocument {
    partnerUuid: string;
    currency: string;
    scale: RebateScaleStep[];
    assortment?: AssortmentTerms | null;
}

export interface RebateMeasure extends RebateTurnover {
    // The scale that pays for this fact: empty when the assortment condition is not met.
    scale: RebateScaleStep[];
    assortment: AssortmentProgress | null;
}

export async function measureRebate(
    facts: RebateFactPort,
    ctx: RequestContext,
    document: MeasuredDocument,
    from: string,
    to: string,
    owner: RebateScopeOwner,
): Promise<RebateMeasure | null> {
    const { partnerUuid, currency, scale, assortment: terms } = document;
    const turnover = await facts.turnover(ctx, partnerUuid, currency, from, to, owner);
    if (!turnover) return null;
    if (!terms) return { ...turnover, scale, assortment: null };
    const bought = await facts.boughtItems(ctx, partnerUuid, from, to, terms.items, owner);
    if (!bought) return null;
    const assortment = assortmentProgress(terms, bought);
    return { ...turnover, scale: assortment.met ? scale : [], assortment };
}

// A turnover scale counts from the start of the document; an assortment is judged within one settlement interval.
export function currentWindow(
    document: {
        periodFrom: string;
        periodTo: string;
        settlementInterval: string;
        assortment?: AssortmentTerms | null;
    },
    factTo: string,
    today: string = new Date().toISOString().slice(0, 10),
): SettlementPeriod {
    const { periodFrom, periodTo } = document;
    if (!document.assortment) return { from: periodFrom, to: factTo };
    const capped = today < factTo ? today : factTo;
    const day = capped < periodFrom ? periodFrom : capped;
    const interval = document.settlementInterval as SettlementInterval;
    const period = periodOf(periodFrom, periodTo, interval, day);
    return { from: period.from, to: period.to < factTo ? period.to : factTo };
}
