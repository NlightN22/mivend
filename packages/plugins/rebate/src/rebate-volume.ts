import type { RequestContext } from '@vendure/core';

import { progressOf, rateFor, type RebateProgress, type RebateScaleStep } from './rebate-scale';
import type { SalesLine } from './rebate-sales-lines';
import type { RebateScopeOwner } from './rebate-turnover-filter';

export const VOLUME_METRIC = 'volume';

export interface RebateVolumeSource {
    // Signed kilograms of the lines (returns negative); null when a quantity or a weight is unknown.
    weigh(ctx: RequestContext, lines: SalesLine[]): Promise<number | null>;
    volume(
        ctx: RequestContext,
        partnerUuid: string,
        currency: string,
        from: string,
        to: string,
        owner: RebateScopeOwner,
    ): Promise<number | null>;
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
}

// Steps of a volume document are in kilograms, its goal stays money.
export function measuredProgress(
    fact: Fact,
    documentScale: RebateScaleStep[],
    goalAmount: number | null,
): RebateProgress & { volumeKg: number | null } {
    const volumeKg = fact.volumeKg ?? null;
    if (volumeKg === null) return { ...progressOf(fact.scale, fact.amount, goalAmount), volumeKg };
    const steps = progressOf(documentScale, volumeKg, null);
    return {
        ...steps,
        missingToNext: steps.missingToNext === null ? null : grams(steps.missingToNext),
        goalPercent: progressOf([], fact.amount, goalAmount).goalPercent,
        volumeKg,
    };
}
