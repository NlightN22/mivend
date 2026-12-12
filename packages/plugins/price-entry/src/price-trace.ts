import { createHash } from 'node:crypto';
import type { CriterionReport, CriterionResult } from '@mivend/plugin-commercial-scope';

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

export interface CandidateScope {
    uuid: string;
    version: number;
    // Slice definition versions the answer was computed with, to reproduce it later.
    definitionVersions: Record<string, number>;
    result: CriterionResult;
    criteria: CriterionReport[];
}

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
    step?: WaterfallStep;
    // True for the largest benefit inside its step, whether or not that step won overall.
    stepWinner?: boolean;
    // Only on a rule that has a scope.
    scope?: CandidateScope;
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

    add(candidate: TraceCandidate): void {
        const sameOutcome = this.candidates.filter(c => c.applicable === candidate.applicable);
        if (sameOutcome.length >= MAX_TRACE_CANDIDATES) {
            this.truncated = true;
            return;
        }
        this.candidates.push(candidate);
    }

    // Largest benefit wins inside each step, then the largest step winner wins; the first of equal percents
    // wins, so the result equals priceAfterBestPercent over all sources.
    settle(): TraceCandidate | null {
        const stepWinners = new Map<WaterfallStep, TraceCandidate>();
        for (const c of this.candidates) {
            c.step = stepOf(c.kind);
            c.stepWinner = false;
            if (!c.applicable) continue;
            const best = stepWinners.get(c.step);
            if (best === undefined || c.percent > best.percent) stepWinners.set(c.step, c);
        }
        let winner: TraceCandidate | null = null;
        for (const c of this.candidates) {
            if (!c.applicable || stepWinners.get(c.step!) !== c) continue;
            c.stepWinner = true;
            if (winner === null || c.percent > winner.percent) winner = c;
        }
        for (const c of this.candidates) {
            if (c.applicable) c.reason = c === winner ? 'won' : 'lower-percent';
        }
        return winner;
    }
}

// Null when the line had no base price: nothing was decided, so there is nothing to keep.
export function toLineTrace(
    collector: PriceTraceCollector,
    customerPrice: number | null,
): LineTrace | null {
    if (!collector.base || customerPrice === null) return null;
    const winner = collector.settle();
    return {
        ...collector.base,
        percent: winner?.percent ?? null,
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
