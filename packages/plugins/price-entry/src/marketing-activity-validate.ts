import { UserInputError } from '@vendure/core';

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
