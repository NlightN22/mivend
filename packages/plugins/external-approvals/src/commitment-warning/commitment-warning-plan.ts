import { MAX_PLANNER_REQUEUES, REQUEUE_AFTER_MS } from '../plan-review/plan-review-plan';
import { SHORTFALL_UPDATE_STEP } from './commitment-warning-body';

export const FORECAST_DAYS = 7;

export interface WarningTaskState {
    status: 'open' | 'closed';
    sendStatus: 'idle' | 'queued' | 'sent' | 'failed';
    sentPercent: number;
    rejected: boolean;
    untried: boolean;
    plannerRequeues: number;
    failedForMs: number;
}

export interface WarningSituation {
    // The forecast condition of the commitment tracking holds today: judged, below the target, in the last week.
    warn: boolean;
    percent: number | null;
    filed: boolean;
}

export type WarningDecision = 'open' | 'update' | 'close' | 'close-local' | 'requeue' | 'skip';

const mayRequeue = (task: WarningTaskState): boolean =>
    !task.rejected &&
    task.plannerRequeues < MAX_PLANNER_REQUEUES &&
    task.failedForMs >= REQUEUE_AFTER_MS;

// After a non-fulfilment filing nothing more is sent: Work closes the warnings of that commitment itself.
export function planWarning(
    latest: WarningTaskState | null,
    now: WarningSituation,
): WarningDecision {
    if (!latest) return now.warn && !now.filed ? 'open' : 'skip';
    if (latest.status === 'closed') return 'skip';
    if (latest.sendStatus === 'queued' || latest.sendStatus === 'sent') {
        return latest.untried && (!now.warn || now.filed) ? 'close-local' : 'skip';
    }
    if (latest.sendStatus === 'failed') return mayRequeue(latest) ? 'requeue' : 'skip';
    if (now.filed) return 'skip';
    if (!now.warn) return 'close';
    const moved =
        now.percent !== null && Math.abs(now.percent - latest.sentPercent) >= SHORTFALL_UPDATE_STEP;
    return moved ? 'update' : 'skip';
}

export const daysBetween = (from: string, to: string): number =>
    Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

// Mirrors forecastWarningDue of the commitment tracking, without its "not yet warned" stamp.
export function forecastCondition(input: {
    live: boolean;
    state: string;
    forecastRatio: string | null;
    periodEnd: string;
    today: string;
}): boolean {
    const left = daysBetween(input.today, input.periodEnd);
    return (
        input.live &&
        input.state !== 'GRACE' &&
        input.forecastRatio !== null &&
        Number(input.forecastRatio) < 1 &&
        left >= 0 &&
        left <= FORECAST_DAYS
    );
}
