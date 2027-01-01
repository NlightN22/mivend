import { AdminApiError } from './client';

const ERROR_KEYS: Record<string, string> = {
    CHECK_SCHEDULE_HARD_CONTROL: 'settingsSystem.policies.schedule.refusal.hardControl',
    CHECK_SCHEDULE_WARN_NOT_ALLOWED: 'settingsSystem.policies.schedule.refusal.warnNotAllowed',
    CHECK_SCHEDULE_DATES_REVERSED: 'settingsSystem.policies.schedule.datesReversed',
};

export const CHECK_SCHEDULE_ERROR_KEYS = Object.values(ERROR_KEYS);

// An unknown code keeps the server's own text.
export function checkScheduleErrorMessage(e: unknown, translate: (key: string) => string): string {
    const key = e instanceof AdminApiError && e.code ? ERROR_KEYS[e.code] : undefined;
    if (key) return translate(key);
    return e instanceof Error ? e.message : String(e);
}
