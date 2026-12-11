export const DEFAULT_SYNC_INTERVAL_MINUTES = 15;
export const MIN_SYNC_INTERVAL_MINUTES = 5;
export const MAX_SYNC_INTERVAL_MINUTES = 1440;

export function isValidSyncInterval(minutes: number): boolean {
    return (
        Number.isInteger(minutes) &&
        minutes >= MIN_SYNC_INTERVAL_MINUTES &&
        minutes <= MAX_SYNC_INTERVAL_MINUTES
    );
}

export function clampSyncInterval(minutes: number | null | undefined): number {
    return Math.min(
        Math.max(minutes ?? DEFAULT_SYNC_INTERVAL_MINUTES, MIN_SYNC_INTERVAL_MINUTES),
        MAX_SYNC_INTERVAL_MINUTES,
    );
}
