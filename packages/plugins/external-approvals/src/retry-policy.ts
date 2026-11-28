export const RETRY_BACKOFF_BASE_MS = 30_000;
export const RETRY_BACKOFF_MAX_MS = 15 * 60_000;
export const RETRY_JITTER_RATIO = 0.2;
export const RETRY_WALL_CLOCK_BUDGET_MS = 24 * 60 * 60_000;

export function backoffMs(
    attemptsAfterThisFailure: number,
    random: () => number = Math.random,
): number {
    const raw = RETRY_BACKOFF_BASE_MS * 2 ** Math.max(0, attemptsAfterThisFailure - 1);
    const capped = Math.min(raw, RETRY_BACKOFF_MAX_MS);
    return Math.round(capped * (1 + (random() * 2 - 1) * RETRY_JITTER_RATIO));
}

export type RetryDecision = { give: 'up' } | { give: 'retry'; nextRetryAt: Date };

export function decideRetry(
    now: Date,
    firstFailedAt: Date,
    attemptsAfterThisFailure: number,
    random: () => number = Math.random,
): RetryDecision {
    if (now.getTime() - firstFailedAt.getTime() > RETRY_WALL_CLOCK_BUDGET_MS) return { give: 'up' };
    return {
        give: 'retry',
        nextRetryAt: new Date(now.getTime() + backoffMs(attemptsAfterThisFailure, random)),
    };
}
