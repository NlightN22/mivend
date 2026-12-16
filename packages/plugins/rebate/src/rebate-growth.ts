import type { RebateScaleStep } from './rebate-scale';

export const GROWTH_METRIC = 'growth';
export const BASE_PERIODS = ['previous', 'year-before'];
export const GROWTH_SOURCE = 'sales-analytics';

// Agreed in advance: where the comparison figure comes from and the floor under it. The scale thresholds are whole percents of growth.
export interface GrowthTerms {
    basePeriod: string;
    minimumBase: number | null;
}

export type GrowthIssue =
    | 'GROWTH_TERMS_MISSING'
    | 'GROWTH_NOT_APPLICABLE'
    | 'GOAL_NOT_APPLICABLE'
    | 'BASE_PERIOD_KIND_INVALID'
    | 'MINIMUM_BASE_INVALID'
    | 'GROWTH_SCALE_INVALID';

// The comparison figure of one interval as it was fixed after the interval ended; never recomputed.
export interface GrowthBaseFigure {
    base: number;
    minimumBase: number | null;
    effective: number;
    baseFrom: string;
    baseTo: string;
    basePeriod: string;
    dataDate: string;
    source: string;
}

export type GrowthState = 'unknown' | 'no-base' | 'fixed';

export interface GrowthProgress {
    state: GrowthState;
    base: GrowthBaseFigure | null;
    // Percent of growth of the turnover over the effective base, two decimals; null while there is no base.
    growthPercent: number | null;
}

const wholePositive = (value: number): boolean => Number.isSafeInteger(value) && value > 0;

export function growthIssues(draft: {
    metric: string;
    scale: RebateScaleStep[];
    growth?: GrowthTerms | null;
    goalAmount: number | null;
    goalPartnerCommitmentUuid?: string | null;
}): GrowthIssue[] {
    const terms = draft.growth ?? null;
    if (draft.metric !== GROWTH_METRIC) return terms ? ['GROWTH_NOT_APPLICABLE'] : [];
    const issues: GrowthIssue[] = [];
    if (draft.goalAmount !== null || draft.goalPartnerCommitmentUuid)
        issues.push('GOAL_NOT_APPLICABLE');
    if (draft.scale.some(step => step.threshold < 1)) issues.push('GROWTH_SCALE_INVALID');
    if (!terms) return [...issues, 'GROWTH_TERMS_MISSING'];
    if (!BASE_PERIODS.includes(terms.basePeriod)) issues.push('BASE_PERIOD_KIND_INVALID');
    if (terms.minimumBase !== null && !wholePositive(terms.minimumBase)) {
        issues.push('MINIMUM_BASE_INVALID');
    }
    return issues;
}

export const growthColumn = (terms: GrowthTerms | null | undefined): string | null =>
    terms
        ? JSON.stringify({ basePeriod: terms.basePeriod, minimumBase: terms.minimumBase ?? null })
        : null;

// The larger of the read figure and the agreed minimum; zero or less means there is nothing to grow from.
export const effectiveBase = (base: number, minimumBase: number | null): number =>
    Math.max(base, minimumBase ?? 0, 0);

// The money a turnover must reach for a growth step: the base plus the step's percent, rounded up to a unit.
export function growthThreshold(effective: number, percent: number): number {
    const hundred = BigInt(100);
    return Number(
        (BigInt(effective) * (hundred + BigInt(Math.round(percent))) + hundred - BigInt(1)) /
            hundred,
    );
}

// The growth scale as a turnover scale over the fixed base, so every reader of the scale follows.
export function growthScale(scale: RebateScaleStep[], effective: number): RebateScaleStep[] {
    return scale.map(step => ({ ...step, threshold: growthThreshold(effective, step.threshold) }));
}

export function growthPercentOf(turnover: number, effective: number): number {
    return (
        Number(((BigInt(turnover) - BigInt(effective)) * BigInt(10_000)) / BigInt(effective)) / 100
    );
}

export function growthProgress(
    figure: GrowthBaseFigure | null | undefined,
    turnover: number,
): GrowthProgress {
    if (!figure) return { state: 'unknown', base: null, growthPercent: null };
    if (figure.effective <= 0) return { state: 'no-base', base: figure, growthPercent: null };
    return {
        state: 'fixed',
        base: figure,
        growthPercent: growthPercentOf(turnover, figure.effective),
    };
}
