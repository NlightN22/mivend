import type { PriceDecision } from '@mivend/plugin-commercial-policies';

import type { PriceTraceCollector, TraceCandidate, WaterfallStep } from './price-trace';

export const policyLabel = (p: { number: string; version: number }): string =>
    `${p.number} v${p.version}`;

// Every applied step wins with the price reached after it; the returned candidate (the largest) names the source.
export function settleStacked(
    collector: PriceTraceCollector,
    decision: PriceDecision,
    stepWinners: Map<WaterfallStep, TraceCandidate>,
): TraceCandidate {
    const { cap, stacking } = collector.rules;
    const basePrice = collector.base?.basePrice;
    const stacked = decision.stacked!;
    for (const c of collector.candidates) {
        if (c.applicable) c.reason = 'lower-percent';
    }
    for (const c of stepWinners.values()) c.stepWinner = true;
    for (const { step, total } of stacked) {
        const c = stepWinners.get(step)!;
        const capped = !!cap && total > cap.percent;
        const reached = capped ? cap.percent : total;
        c.reason = capped ? 'won-capped' : 'won';
        if (capped) c.cappedPercent = cap.percent;
        if (capped) c.policy = policyLabel(cap.policy);
        else if (stacked.length > 1) c.policy = policyLabel(stacking!.policy);
        if (basePrice !== undefined) {
            c.runningPrice = Math.round(basePrice * (1 - reached / 100));
        }
    }
    const applied = stacked.map(s => stepWinners.get(s.step)!);
    return applied.reduce((best, c) => (c.percent > best.percent ? c : best));
}
