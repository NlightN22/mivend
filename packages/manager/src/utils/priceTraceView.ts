import type { LineDecisionTrace, TraceCandidate } from '../api/orderLineDecisionTrace';

export const WATERFALL_STEPS = ['special-terms', 'marketing', 'operative'] as const;
export type TraceStep = (typeof WATERFALL_STEPS)[number];

export interface CandidateView {
    candidate: TraceCandidate;
    won: boolean;
    stepWinner: boolean;
}

export interface StepView {
    step: TraceStep;
    candidates: CandidateView[];
}

const KIND_STEP: Record<string, TraceStep> = {
    setup: 'special-terms',
    promo: 'marketing',
    ladder: 'operative',
    grant: 'operative',
};

function stepOf(candidate: TraceCandidate): TraceStep {
    const own = WATERFALL_STEPS.find(s => s === candidate.step);
    return own ?? KIND_STEP[candidate.kind] ?? 'operative';
}

// Groups the stored candidates by waterfall step in step order; nothing is recomputed.
export function stepsOf(trace: LineDecisionTrace): StepView[] {
    const views = WATERFALL_STEPS.map(step => ({ step, candidates: [] as CandidateView[] }));
    for (const candidate of trace.candidates) {
        const view = views.find(v => v.step === stepOf(candidate));
        view?.candidates.push({
            candidate,
            // A stacked step stays applied when the cap cuts the total at it.
            won:
                candidate.applicable &&
                (candidate.reason === 'won' || candidate.runningPrice != null),
            stepWinner: candidate.stepWinner === true,
        });
    }
    for (const view of views) {
        view.candidates.sort(
            (a, b) =>
                Number(b.candidate.applicable) - Number(a.candidate.applicable) ||
                b.candidate.percent - a.candidate.percent,
        );
    }
    return views.filter(v => v.candidates.length > 0);
}

export interface TraceStaleness {
    priceChanged: boolean;
    setChanged: boolean;
    mismatch: boolean;
}

export function stalenessOf(trace: LineDecisionTrace): TraceStaleness {
    return {
        priceChanged: !trace.matchesCurrentPrice,
        setChanged: !trace.setMatchesCurrentPrices,
        mismatch: trace.captureMismatch,
    };
}

export function traceByLine(traces: LineDecisionTrace[]): Map<string, LineDecisionTrace> {
    return new Map(traces.map(t => [t.orderLineId, t]));
}
