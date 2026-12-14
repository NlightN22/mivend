export interface RebateScaleStep {
    threshold: number;
    ratePercent: number;
}

export type ScaleIssue =
    | 'EMPTY'
    | 'NOT_ASCENDING'
    | 'NEGATIVE_THRESHOLD'
    | 'RATE_OUT_OF_RANGE'
    | 'RATE_NOT_RISING';

const PPM = 1_000_000n;

export function validateScale(scale: RebateScaleStep[]): ScaleIssue[] {
    const issues = new Set<ScaleIssue>();
    if (scale.length === 0) issues.add('EMPTY');
    scale.forEach((step, i) => {
        if (!Number.isInteger(step.threshold) || step.threshold < 0)
            issues.add('NEGATIVE_THRESHOLD');
        if (!(step.ratePercent > 0 && step.ratePercent <= 100)) issues.add('RATE_OUT_OF_RANGE');
        const prev = scale[i - 1];
        if (prev && step.threshold <= prev.threshold) issues.add('NOT_ASCENDING');
        if (prev && step.ratePercent < prev.ratePercent) issues.add('RATE_NOT_RISING');
    });
    return [...issues];
}

// The rate of the highest step reached applies to the whole turnover; below the first step there is no rebate.
export function rateFor(scale: RebateScaleStep[], turnover: number): number {
    let rate = 0;
    for (const step of scale) {
        if (turnover >= step.threshold) rate = step.ratePercent;
    }
    return rate;
}

export function amountFor(turnover: number, ratePercent: number): number {
    if (turnover <= 0 || ratePercent <= 0) return 0;
    const ratePpm = BigInt(Math.round(ratePercent * 10_000));
    return Number((BigInt(turnover) * ratePpm) / PPM);
}

export interface Accrual {
    ratePercent: number;
    cumulative: number;
    delta: number;
}

// cumulative = rate(whole turnover) x whole turnover, capped by the limit; delta may be negative when a return lowers a step.
export function accrualDelta(
    scale: RebateScaleStep[],
    cumulativeTurnover: number,
    alreadyAccrued: number,
    limit: number | null,
): Accrual {
    const ratePercent = rateFor(scale, cumulativeTurnover);
    const raw = amountFor(cumulativeTurnover, ratePercent);
    const cumulative = limit === null ? raw : Math.min(raw, limit);
    return { ratePercent, cumulative, delta: cumulative - alreadyAccrued };
}

export interface RebateProgress {
    ratePercent: number;
    currentStep: number | null;
    nextStep: number | null;
    nextThreshold: number | null;
    nextRatePercent: number | null;
    missingToNext: number | null;
    goalPercent: number | null;
}

// Where the partner stands on the scale and against the goal; a missing fact is not progress, the caller passes null for "unknown".
export function progressOf(
    scale: RebateScaleStep[],
    turnover: number,
    goalAmount: number | null,
): RebateProgress {
    const reached = scale.reduce((last, step, i) => (turnover >= step.threshold ? i : last), -1);
    const next = scale[reached + 1];
    return {
        ratePercent: reached >= 0 ? scale[reached].ratePercent : 0,
        currentStep: reached >= 0 ? reached : null,
        nextStep: next ? reached + 1 : null,
        nextThreshold: next ? next.threshold : null,
        nextRatePercent: next ? next.ratePercent : null,
        missingToNext: next ? next.threshold - turnover : null,
        goalPercent: goalAmount ? Math.min(100, Math.floor((turnover * 100) / goalAmount)) : null,
    };
}

// What the whole turnover settles at its step, capped by the limit, minus what is already settled; never below zero.
export function amountIfEnded(
    scale: RebateScaleStep[],
    turnover: number,
    limit: number | null,
    alreadySettled: number,
): number {
    const raw = amountFor(turnover, rateFor(scale, turnover));
    const capped = limit === null ? raw : Math.min(raw, limit);
    return Math.max(0, capped - alreadySettled);
}

// The total rebate if the turnover reached the goal figure, capped by the limit; null without a goal or when the goal is below the first step.
export function amountAtGoal(
    scale: RebateScaleStep[],
    goalAmount: number | null,
    limit: number | null,
): number | null {
    if (!goalAmount) return null;
    const rate = rateFor(scale, goalAmount);
    if (rate <= 0) return null;
    const raw = amountFor(goalAmount, rate);
    return limit === null ? raw : Math.min(raw, limit);
}
