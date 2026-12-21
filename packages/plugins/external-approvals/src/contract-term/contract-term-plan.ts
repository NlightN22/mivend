import { addDays } from '@mivend/plugin-counterparty';

import { MAX_PLANNER_REQUEUES, REQUEUE_AFTER_MS } from '../plan-review/plan-review-plan';
import { CONTRACT_BLOCKED_KIND } from './contract-term-body';
import type { WantedTask } from './contract-term-state';

export interface TermTaskState {
    status: 'open' | 'closed';
    closedOutcome: string | null;
    endDate: string;
    contentKey: string;
    sendStatus: 'idle' | 'queued' | 'sent' | 'failed';
    pendingCloses: boolean;
    // Queued and never claimed for sending, so Work cannot have it.
    untried: boolean;
    rejected: boolean;
    plannerRequeues: number;
    failedForMs: number;
}

export type TermDecision = 'open' | 'update' | 'close' | 'requeue' | 'skip';

const mayRequeue = (task: TermTaskState): boolean =>
    !task.rejected &&
    task.plannerRequeues < MAX_PLANNER_REQUEUES &&
    task.failedForMs >= REQUEUE_AFTER_MS;

// A first reminder needs a reached threshold; an open task only needs its term to still be running.
const due = (wanted: WantedTask): boolean =>
    wanted.kind !== 'contract.expiry' || wanted.stage !== null;

function decideOpen(task: TermTaskState, wanted: WantedTask | null): TermDecision {
    const stale = !wanted || wanted.endDate !== task.endDate;
    if (task.untried && stale) return 'close';
    if (task.sendStatus === 'queued' || task.sendStatus === 'sent') return 'skip';
    if (task.pendingCloses) return mayRequeue(task) ? 'requeue' : 'skip';
    if (stale) return 'close';
    if (wanted.contentKey !== task.contentKey) return 'update';
    return task.sendStatus === 'failed' && mayRequeue(task) ? 'requeue' : 'skip';
}

// `open` is the open task of one contract and kind; `sameTerm` is the latest task of the wanted end date.
export function decideTermTask(
    open: TermTaskState | null,
    sameTerm: TermTaskState | null,
    wanted: WantedTask | null,
): TermDecision {
    if (open) return decideOpen(open, wanted);
    if (!wanted || !due(wanted)) return 'skip';
    // A task the person ended stays ended for this term; only one this system withdrew comes back.
    return !sameTerm || sameTerm.closedOutcome === 'auto-closed' ? 'open' : 'skip';
}

// The ERP term backfill closes years of history at once: old blocked ends get no task, and one pass opens a bounded number.
export const MAX_NEW_TASKS_PER_RUN = 200;
export const BLOCKED_TASK_MAX_AGE_DAYS = 30;

export function mayOpenTask(
    kind: string,
    endDate: string,
    today: string,
    budget: { newTasks: number },
): boolean {
    if (kind === CONTRACT_BLOCKED_KIND && endDate < addDays(today, -BLOCKED_TASK_MAX_AGE_DAYS)) {
        return false;
    }
    if (budget.newTasks <= 0) return false;
    budget.newTasks -= 1;
    return true;
}
