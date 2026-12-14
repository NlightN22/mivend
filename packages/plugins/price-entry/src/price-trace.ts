import { createHash } from 'node:crypto';
import { NO_PRICE_RULES, decidePercent, type PriceRules } from '@mivend/plugin-commercial-policies';

export type TraceKind = 'ladder' | 'grant' | 'promo' | 'setup' | 'manual';

// ADR-010 waterfall steps, in order. Today the steps compete by the largest percent; a compatibility policy may stack them later.
export const WATERFALL_STEPS = ['special-terms', 'marketing', 'operative'] as const;
export type WaterfallStep = (typeof WATERFALL_STEPS)[number];

const STEP_OF_KIND: Record<TraceKind, WaterfallStep> = {
    setup: 'special-terms',
    promo: 'marketing',
    ladder: 'operative',
    grant: 'operative',
    manual: 'operative',
};

export const stepOf = (kind: TraceKind): WaterfallStep => STEP_OF_KIND[kind];

export type ThresholdMetric = 'quantity' | 'amount' | 'weight';

export interface TraceCandidate {
    kind: TraceKind;
    ruleId: string;
    ruleVersion: string;
    percent: number;
    applicable: boolean;
    // won or lower-percent for applicable rules; the failed condition otherwise.
    reason: string;
    have?: number;
    need?: number;
    metric?: ThresholdMetric;
    step?: WaterfallStep;
    // True for the largest benefit inside its step, whether or not that step won overall.
    stepWinner?: boolean;
    // The commercial policy (number and version) that decided or cut this candidate.
    policy?: string;
    cappedPercent?: number;
}

export const MAX_TRACE_CANDIDATES = 25;

export function ruleVersion(parts: unknown[]): string {
    return createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16);
}

// Bounded per outcome so a catalog with many rules cannot grow a stored trace without limit.
export class PriceTraceCollector {
    readonly candidates: TraceCandidate[] = [];
    truncated = false;
    base: { priceTypeCode: string; basePrice: number } | null = null;
    // Published commercial policies in force for this line.
    rules: PriceRules = NO_PRICE_RULES;

    add(candidate: TraceCandidate): void {
        const sameOutcome = this.candidates.filter(c => c.applicable === candidate.applicable);
        if (sameOutcome.length >= MAX_TRACE_CANDIDATES) {
            this.truncated = true;
            return;
        }
        this.candidates.push(candidate);
    }

    // Largest benefit wins inside each step; between steps the same, unless a published priority or cap policy
    // says otherwise. The first of equal percents wins, so the result equals the price the resolution returns.
    settle(): TraceCandidate | null {
        const stepWinners = new Map<WaterfallStep, TraceCandidate>();
        for (const c of this.candidates) {
            c.step = stepOf(c.kind);
            c.stepWinner = false;
            delete c.policy;
            delete c.cappedPercent;
            if (!c.applicable) continue;
            const best = stepWinners.get(c.step);
            if (best === undefined || c.percent > best.percent) stepWinners.set(c.step, c);
        }
        const byStep = Object.fromEntries(
            [...stepWinners].map(([step, c]) => [step, c.percent]),
        ) as Partial<Record<WaterfallStep, number>>;
        const decision = decidePercent(byStep, this.rules);
        let winner: TraceCandidate | null = null;
        for (const c of this.candidates) {
            if (!c.applicable || stepWinners.get(c.step!) !== c) continue;
            c.stepWinner = true;
            const chosen = this.rules.priority
                ? c.step === decision.step
                : winner === null || c.percent > winner.percent;
            if (chosen) winner = c;
        }
        for (const c of this.candidates) {
            if (!c.applicable) continue;
            const outranks = winner !== null && c.percent > winner.percent;
            c.reason = c === winner ? 'won' : outranks ? 'lower-priority' : 'lower-percent';
            if (c.reason === 'lower-priority') c.policy = label(this.rules.priority!.policy);
        }
        const { cap } = this.rules;
        if (winner && cap && winner.percent > cap.percent) {
            winner.reason = 'won-capped';
            winner.cappedPercent = cap.percent;
            winner.policy = label(cap.policy);
        }
        return winner;
    }
}

const label = (p: { number: string; version: number }): string => `${p.number} v${p.version}`;

// Null when the line had no base price: nothing was decided, so there is nothing to keep.
export function toLineTrace(
    collector: PriceTraceCollector,
    customerPrice: number | null,
): LineTrace | null {
    if (!collector.base || customerPrice === null) return null;
    const winner = collector.settle();
    return {
        ...collector.base,
        percent: winner?.cappedPercent ?? winner?.percent ?? null,
        customerPrice,
        winner,
        candidates: collector.candidates,
        truncated: collector.truncated,
    };
}

export interface LineTrace {
    priceTypeCode: string;
    basePrice: number;
    percent: number | null;
    customerPrice: number;
    winner: TraceCandidate | null;
    candidates: TraceCandidate[];
    truncated: boolean;
}
