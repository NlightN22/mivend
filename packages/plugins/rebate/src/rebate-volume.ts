import type { FulfilmentProgress } from './rebate-fulfilment';
import { progressOf, rateFor, type RebateProgress, type RebateScaleStep } from './rebate-scale';
import type { SalesLine } from './rebate-sales-lines';

export const VOLUME_METRIC = 'volume';

export interface VolumeFigure {
    // Net kilograms of the goods with a weight; the scale thresholds compare to this.
    volumeKg: number;
    // Net money of the goods without a weight, left out of both the kilograms and the money base.
    unweighedAmount: number;
}

export interface VolumeFact extends VolumeFigure {
    amount: number;
    // Money of weighed goods in sales not paid yet, left out of the kilograms and the amount.
    unpaidAmount?: number;
    dataDate: Date;
}

export const judgedByWeight = (document: {
    metric: string;
    commitmentTerms?: { kind: string } | null;
}): boolean => document.metric === VOLUME_METRIC || document.commitmentTerms?.kind === 'weight';

export const isWeighed = (line: SalesLine): boolean => line.weightGrams != null;

// Signed: return lines carry negative weights.
export const kilogramsOf = (lines: SalesLine[]): number =>
    lines.reduce((sum, l) => sum + (l.weightGrams ?? 0), 0) / 1000;

// The threshold goods and the paid goods are one set: the weighed lines of the document's scope.
export function volumeOf(lines: SalesLine[]): Omit<VolumeFact, 'dataDate'> {
    const weighed = lines.filter(isWeighed);
    const money = (rows: SalesLine[]): number => rows.reduce((sum, l) => sum + l.baseAmount, 0);
    return {
        volumeKg: kilogramsOf(weighed),
        amount: money(weighed),
        unweighedAmount: money(lines.filter(l => !isWeighed(l))),
    };
}

const grams = (kg: number): number => Math.round(kg * 1000) / 1000;

// Thresholds are kilograms, the rate reached pays on the whole money turnover: a one-step money scale.
export function volumeScale(scale: RebateScaleStep[], kg: number): RebateScaleStep[] {
    const ratePercent = rateFor(scale, kg);
    return ratePercent > 0 ? [{ threshold: 0, ratePercent }] : [];
}

interface Fact {
    amount: number;
    scale: RebateScaleStep[];
    volumeKg?: number | null;
    unweighedAmount?: number | null;
    commitment?: FulfilmentProgress | null;
}

// Steps of a volume document are in kilograms; it takes no money goal.
export function measuredProgress(
    fact: Fact,
    documentScale: RebateScaleStep[],
    goalAmount: number | null,
): RebateProgress & {
    volumeKg: number | null;
    unweighedAmount: number | null;
    commitment: FulfilmentProgress | null;
} {
    const volumeKg = fact.volumeKg ?? null;
    const unweighedAmount = fact.unweighedAmount ?? null;
    const commitment = fact.commitment ?? null;
    if (commitment) {
        const rate = documentScale[0]?.ratePercent ?? 0;
        return {
            ratePercent: commitment.met ? rate : 0,
            currentStep: commitment.met ? 0 : null,
            nextStep: commitment.met ? null : 0,
            nextThreshold: null,
            nextRatePercent: commitment.met ? null : rate,
            missingToNext: null,
            goalPercent: null,
            volumeKg,
            unweighedAmount,
            commitment,
        };
    }
    if (volumeKg === null) {
        return {
            ...progressOf(fact.scale, fact.amount, goalAmount),
            volumeKg,
            unweighedAmount,
            commitment,
        };
    }
    const steps = progressOf(documentScale, volumeKg, null);
    return {
        ...steps,
        missingToNext: steps.missingToNext === null ? null : grams(steps.missingToNext),
        volumeKg,
        unweighedAmount,
        commitment,
    };
}
