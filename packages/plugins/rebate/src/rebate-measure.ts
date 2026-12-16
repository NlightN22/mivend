import type { RequestContext } from '@vendure/core';

import {
    assortmentProgress,
    type AssortmentProgress,
    type AssortmentTerms,
} from './rebate-assortment';
import {
    growthProgress,
    growthScale,
    type GrowthBaseFigure,
    type GrowthProgress,
    type GrowthTerms,
} from './rebate-growth';
import type { RebateFactPort, RebateTurnover } from './rebate-fact-source';
import { periodOf, type SettlementInterval, type SettlementPeriod } from './rebate-periods';
import type { RebateScaleStep } from './rebate-scale';
import type { RebateScopeOwner } from './rebate-turnover-filter';

export interface MeasuredDocument {
    partnerUuid: string;
    currency: string;
    scale: RebateScaleStep[];
    assortment?: AssortmentTerms | null;
    growth?: GrowthTerms | null;
    // The base fixed for the interval; absent while it is not known yet, which pays nothing.
    growthBase?: GrowthBaseFigure | null;
}

// An assortment or a growth document is judged within one settlement interval, never on the turnover since its start.
export const judgedPerInterval = (document: {
    assortment?: AssortmentTerms | null;
    growth?: GrowthTerms | null;
}): boolean => !!(document.assortment || document.growth);

export interface RebateMeasure extends RebateTurnover {
    // The scale that pays for this fact: empty when the assortment condition is not met.
    scale: RebateScaleStep[];
    assortment: AssortmentProgress | null;
    growth: GrowthProgress | null;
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
    if (document.growth) {
        const growth = growthProgress(document.growthBase, turnover.amount);
        const figure = growth.state === 'fixed' ? growth.base : null;
        return {
            ...turnover,
            scale: figure ? growthScale(scale, figure.effective) : [],
            assortment: null,
            growth,
        };
    }
    if (!terms) return { ...turnover, scale, assortment: null, growth: null };
    const bought = await facts.boughtItems(ctx, partnerUuid, from, to, terms.items, owner);
    if (!bought) return null;
    const assortment = assortmentProgress(terms, bought);
    return { ...turnover, scale: assortment.met ? scale : [], assortment, growth: null };
}

// A turnover scale counts from the start of the document; an assortment or a growth is judged within one settlement interval.
export function currentWindow(
    document: {
        periodFrom: string;
        periodTo: string;
        settlementInterval: string;
        assortment?: AssortmentTerms | null;
        growth?: GrowthTerms | null;
    },
    factTo: string,
    today: string = new Date().toISOString().slice(0, 10),
): SettlementPeriod {
    const { periodFrom, periodTo } = document;
    if (!judgedPerInterval(document)) return { from: periodFrom, to: factTo };
    const capped = today < factTo ? today : factTo;
    const day = capped < periodFrom ? periodFrom : capped;
    const interval = document.settlementInterval as SettlementInterval;
    const period = periodOf(periodFrom, periodTo, interval, day);
    return { from: period.from, to: period.to < factTo ? period.to : factTo };
}
