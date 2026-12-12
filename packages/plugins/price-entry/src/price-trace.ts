import { createHash } from 'node:crypto';

export type TraceKind = 'ladder' | 'grant' | 'promo' | 'setup' | 'manual';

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

    // Same rule as priceAfterBestPercent: the highest percent wins, the first one on a tie.
    settle(): TraceCandidate | null {
        let winner: TraceCandidate | null = null;
        for (const c of this.candidates) {
            if (c.applicable && (winner === null || c.percent > winner.percent)) winner = c;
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
