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
