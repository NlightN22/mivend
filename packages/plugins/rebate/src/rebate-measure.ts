import type { RequestContext } from '@vendure/core';

import {
    assortmentProgress,
    type AssortmentProgress,
    type AssortmentTerms,
} from './rebate-assortment';
import {
    FULFILMENT_METRIC,
    fulfilmentProgress,
    fulfilmentScale,
    type CommitmentTerms,
    type FulfilmentProgress,
} from './rebate-fulfilment';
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
import { VOLUME_METRIC, volumeScale } from './rebate-volume';
import type { RebateScopeOwner } from './rebate-turnover-filter';

export interface MeasuredDocument {
    partnerUuid: string;
    currency: string;
    metric: string;
    scale: RebateScaleStep[];
    // The rejoin date of a participation: nothing before it is counted, the periods stay those of the program.
    countedFrom?: string | null;
    assortment?: AssortmentTerms | null;
    growth?: GrowthTerms | null;
    // Set only for a commitment-fulfilment document.
    commitmentTerms?: CommitmentTerms | null;
    // The base fixed for the interval; absent while it is not known yet, which pays nothing.
    growthBase?: GrowthBaseFigure | null;
}

export const countedSince = (from: string, countedFrom?: string | null): string =>
    countedFrom && countedFrom > from ? countedFrom : from;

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
    commitment: FulfilmentProgress | null;
    // Net shipped kilograms of a volume document, null for any other metric.
    volumeKg: number | null;
    // Volume only: money of goods without a weight, outside the amount.
    unweighedAmount: number | null;
    // Money of sales not paid yet, left out of the amount: only the paid share of a sale counts.
    unpaidAmount: number;
}

export async function measureRebate(
    facts: RebateFactPort,
    ctx: RequestContext,
    document: MeasuredDocument,
    since: string,
    to: string,
    owner: RebateScopeOwner,
): Promise<RebateMeasure | null> {
    const from = countedSince(since, document.countedFrom);
    const { partnerUuid, currency, scale, assortment: terms } = document;
    const other = {
        assortment: null,
        growth: null,
        commitment: null,
        volumeKg: null,
        unweighedAmount: null,
        unpaidAmount: 0,
    };
    if (document.metric === FULFILMENT_METRIC) {
        const commitment = document.commitmentTerms;
        if (!commitment) return null;
        const fact = await facts.commitment(
            ctx,
            partnerUuid,
            currency,
            from,
            to,
            owner,
            commitment,
        );
        if (!fact) return null;
        const done = fulfilmentProgress(commitment, fact.volumeKg ?? fact.amount);
        return {
            ...other,
            ...fact,
            unpaidAmount: fact.unpaidAmount ?? 0,
            scale: fulfilmentScale(scale, done.met),
            commitment: done,
        };
    }
    if (document.metric === VOLUME_METRIC) {
        const fact = await facts.volume(ctx, partnerUuid, currency, from, to, owner);
        if (!fact) return null;
        return {
            ...other,
            ...fact,
            unpaidAmount: fact.unpaidAmount ?? 0,
            scale: volumeScale(scale, fact.volumeKg),
        };
    }
    // A growth base is fixed from shipped turnover, so growth is judged on shipped sales too.
    const fact = await facts.turnover(
        ctx,
        partnerUuid,
        currency,
        from,
        to,
        owner,
        !document.growth,
    );
    if (!fact) return null;
    const turnover = { ...fact, unpaidAmount: fact.unpaidAmount ?? 0 };
    if (document.growth) {
        const growth = growthProgress(document.growthBase, turnover.amount);
        const figure = growth.state === 'fixed' ? growth.base : null;
        return {
            ...turnover,
            ...other,
            scale: figure ? growthScale(scale, figure.effective) : [],
            growth,
        };
    }
    if (!terms) return { ...other, ...turnover, scale };
    const bought = await facts.boughtItems(ctx, partnerUuid, from, to, terms.items, owner);
    if (!bought) return null;
    const assortment = assortmentProgress(terms, bought);
    return { ...other, ...turnover, scale: assortment.met ? scale : [], assortment };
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
