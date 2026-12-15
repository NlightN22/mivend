import { fromMinor, toDecimal, toMinor, type RebateStepForm } from './rebateDraft';

export const MAX_LADDER_STEPS = 10;
export const LADDER_METRICS = ['weight', 'amount'] as const;

// The steps are typed like a rebate scale: `rate` is the discount percent of the step.
export interface LadderForm {
    metric: string;
    steps: RebateStepForm[];
}

export interface LadderValue {
    metric: string;
    steps: Array<{ threshold: number; percent: number }>;
}

export type LadderError = 'required' | 'threshold' | 'percent' | 'ascending' | 'rising' | 'range';

export const emptyLadder = (): LadderForm => ({
    metric: 'weight',
    steps: [{ threshold: '', rate: '' }],
});

const readPercent = (text: string): number | null =>
    /^\d+$/.test(text.trim()) ? Number(text) : null;

// An amount is typed in whole currency units and sent in minor units; a weight is kilograms as typed.
const readThreshold = (metric: string, text: string): number | null =>
    metric === 'amount' ? toMinor(text) : toDecimal(text, 3);

export function ladderFromValue(value: LadderValue): LadderForm {
    return {
        metric: value.metric,
        steps: value.steps.map(s => ({
            threshold: value.metric === 'amount' ? fromMinor(s.threshold) : String(s.threshold),
            rate: String(s.percent),
        })),
    };
}

// Errors by control: `step-<i>-threshold` and `step-<i>-rate`. The server repeats every check.
export function ladderErrors(
    form: LadderForm,
    range: { min: number | null; max: number | null } = { min: null, max: null },
): Record<string, LadderError> {
    const errors: Record<string, LadderError> = {};
    let previousThreshold: number | null = null;
    let previousPercent: number | null = null;
    form.steps.forEach((step, i) => {
        const threshold = readThreshold(form.metric, step.threshold);
        const percent = readPercent(step.rate);
        const at = `step-${i}-threshold`;
        const rate = `step-${i}-rate`;
        if (!step.threshold.trim()) errors[at] = 'required';
        else if (threshold === null || threshold <= 0) errors[at] = 'threshold';
        else if (previousThreshold !== null && threshold <= previousThreshold)
            errors[at] = 'ascending';
        if (!step.rate.trim()) errors[rate] = 'required';
        else if (percent === null || percent < 1 || percent > 100) errors[rate] = 'percent';
        else if (previousPercent !== null && percent <= previousPercent) errors[rate] = 'rising';
        else if (
            (range.min !== null && percent < range.min) ||
            (range.max !== null && percent > range.max)
        )
            errors[rate] = 'range';
        previousThreshold = threshold;
        previousPercent = percent;
    });
    return errors;
}

export function ladderToValue(form: LadderForm): LadderValue | null {
    if (Object.keys(ladderErrors(form)).length > 0) return null;
    return {
        metric: form.metric,
        steps: form.steps.map(s => ({
            threshold: readThreshold(form.metric, s.threshold) as number,
            percent: readPercent(s.rate) as number,
        })),
    };
}
