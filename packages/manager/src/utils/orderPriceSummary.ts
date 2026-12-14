import type { LineDecisionTrace } from '../api/orderLineDecisionTrace';
import { WATERFALL_STEPS, type TraceStep } from './priceTraceView';

export interface SummaryLine {
    id: string;
    quantity: number;
}

export type SummaryGap = 'missing' | 'changed' | 'manual';

// Minor units; null is unknown. A benefit is signed: negative is a markup.
export interface PriceSummary {
    before: number | null;
    benefits: Record<TraceStep, number | null>;
    gaps: SummaryGap[];
}

const STEP_OF_KIND: Record<string, TraceStep> = {
    setup: 'special-terms',
    promo: 'marketing',
    ladder: 'operative',
    grant: 'operative',
    manual: 'operative',
};

const unknownSummary = (gaps: SummaryGap[]): PriceSummary => ({
    before: null,
    benefits: { 'special-terms': null, marketing: null, operative: null },
    gaps,
});

const usable = (line: SummaryLine, trace: LineDecisionTrace): boolean =>
    trace.quantity === line.quantity && trace.matchesCurrentPrice && !trace.captureMismatch;

// Sums the stored decisions; one line without a usable one makes every sum unknown, never a partial figure.
export function summarizeOrderPrice(
    lines: SummaryLine[],
    traces: Map<string, LineDecisionTrace>,
    goodsTotal: number,
): PriceSummary {
    let before = 0;
    const benefits = { 'special-terms': 0, marketing: 0, operative: 0 };
    const gaps = new Set<SummaryGap>();
    let manual = false;
    for (const line of lines) {
        const trace = traces.get(line.id);
        if (!trace) gaps.add('missing');
        else if (!usable(line, trace)) gaps.add('changed');
        else {
            manual ||= trace.kind === 'manual';
            before += trace.basePrice * trace.quantity;
            const step = STEP_OF_KIND[trace.kind];
            if (step) benefits[step] += trace.unitAmount * trace.quantity;
        }
    }
    if (gaps.size) return unknownSummary([...gaps]);
    // A manual line's base price already holds automatic benefits that no trace splits by step.
    if (manual) {
        const hidden = unknownSummary(['manual']);
        hidden.benefits.operative = benefits.operative;
        return hidden;
    }
    const applied = WATERFALL_STEPS.reduce((sum, step) => sum + benefits[step], 0);
    if (before - applied !== goodsTotal) return unknownSummary(['changed']);
    return { before, benefits, gaps: [] };
}
