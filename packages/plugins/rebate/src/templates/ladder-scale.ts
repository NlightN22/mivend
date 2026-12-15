export const LADDER_METRICS = ['weight', 'amount'];
export const MAX_LADDER_STEPS = 10;
// The catalog answers an amount threshold as a GraphQL Int (minor units).
const MAX_AMOUNT_THRESHOLD = 2_147_483_647;

export interface LadderStep {
    // Kilograms for weight, minor currency units for amount; within one order.
    threshold: number;
    percent: number;
}

export interface LadderScale {
    metric: string;
    steps: LadderStep[];
}

export interface TemplateLadder extends LadderScale {
    // True: a document made from the template takes these steps as they are.
    locked: boolean;
}

export type LadderIssue = 'METRIC' | 'STEP_COUNT' | 'THRESHOLD' | 'PERCENT';

// Steps go up: a higher threshold gives a strictly larger whole percent, so the highest reached step wins.
export function ladderIssues({ metric, steps }: LadderScale): LadderIssue[] {
    const issues = new Set<LadderIssue>();
    if (!LADDER_METRICS.includes(metric)) issues.add('METRIC');
    if (steps.length === 0 || steps.length > MAX_LADDER_STEPS) issues.add('STEP_COUNT');
    steps.forEach((step, i) => {
        const previous = steps[i - 1];
        const whole =
            metric !== 'amount' ||
            (Number.isInteger(step.threshold) && step.threshold <= MAX_AMOUNT_THRESHOLD);
        if (!(Number.isFinite(step.threshold) && step.threshold > 0 && whole)) {
            issues.add('THRESHOLD');
        }
        if (previous && step.threshold <= previous.threshold) issues.add('THRESHOLD');
        if (!Number.isInteger(step.percent) || step.percent < 1 || step.percent > 100) {
            issues.add('PERCENT');
        }
        if (previous && step.percent <= previous.percent) issues.add('PERCENT');
    });
    return [...issues];
}
