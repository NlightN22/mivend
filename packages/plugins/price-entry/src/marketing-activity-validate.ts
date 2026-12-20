import { UserInputError } from '@vendure/core';
import { ladderIssues, type LadderScale } from '@mivend/plugin-rebate';

export const MAX_TITLE_LENGTH = 200;
export const MAX_GOAL_LENGTH = 300;

export function validateTitle(raw: string | undefined): string {
    const title = raw?.trim();
    if (!title) throw new UserInputError('A title is required');
    if (title.length > MAX_TITLE_LENGTH) {
        throw new UserInputError(`The title is at most ${MAX_TITLE_LENGTH} characters`);
    }
    return title;
}

export function validateGoal(raw: string | null | undefined): string | null {
    const goal = raw?.trim();
    if (!goal) return null;
    if (goal.length > MAX_GOAL_LENGTH) {
        throw new UserInputError(`The goal is at most ${MAX_GOAL_LENGTH} characters`);
    }
    return goal;
}

export function validateBudget(raw: number | null | undefined): number | null {
    if (raw === null || raw === undefined) return null;
    if (!Number.isSafeInteger(raw) || raw < 0) {
        throw new UserInputError('The budget is a whole amount in minor units, not below 0');
    }
    return raw;
}

export function validateTargetSales(raw: number | null | undefined): number | null {
    if (raw === null || raw === undefined) return null;
    if (!Number.isSafeInteger(raw) || raw < 0) {
        throw new UserInputError('The sales target is a whole amount in minor units, not below 0');
    }
    return raw;
}

// One mechanic per activity: a percent, or a ladder whose top step is the activity's percent.
export function validateMechanic(
    percent: number | null | undefined,
    ladder: LadderScale | null | undefined,
): { percent: number; ladder: LadderScale | null } {
    if (!ladder) {
        if (percent === null || percent === undefined) {
            throw new UserInputError('A discount percent or threshold steps are required');
        }
        return { percent, ladder: null };
    }
    if (percent !== null && percent !== undefined) {
        throw new UserInputError('Give either a discount percent or threshold steps, not both');
    }
    const issues = ladderIssues(ladder);
    if (issues.length > 0) throw new UserInputError(`ladder.INVALID ${issues.join(',')}`);
    const steps = ladder.steps.map(s => ({ threshold: s.threshold, percent: s.percent }));
    return { percent: steps[steps.length - 1].percent, ladder: { metric: ladder.metric, steps } };
}
