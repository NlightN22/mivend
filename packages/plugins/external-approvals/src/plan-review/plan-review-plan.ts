export interface ReviewTaskState {
    status: 'open' | 'closed';
    ownerErpId: string;
    sendStatus: 'idle' | 'queued' | 'sent' | 'failed';
    pendingCloses: boolean;
    // The service rejected the body itself (a 4xx that resending cannot fix).
    rejected: boolean;
    // Queued and never claimed for sending, so Work cannot have it.
    untried?: boolean;
    plannerRequeues: number;
    failedForMs: number;
}

export const MAX_PLANNER_REQUEUES = 3;
export const REQUEUE_AFTER_MS = 60 * 60_000;

// A failed send is re-driven only when it may be transient, not too soon and not forever.
const mayRequeue = (task: ReviewTaskState): boolean =>
    !task.rejected &&
    task.plannerRequeues < MAX_PLANNER_REQUEUES &&
    task.failedForMs >= REQUEUE_AFTER_MS;

export type ReviewDecision =
    | { kind: 'open' }
    | { kind: 'close' }
    | { kind: 'requeue' }
    | { kind: 'skip'; reason: 'sent-already' | 'covered' | 'closing' | 'in-flight' | 'failed' };

// What one pass does for one (change, plan) pair, from its latest task row and whether the change is still pending.
export function planReview(
    latest: ReviewTaskState | null,
    pending: boolean,
    ownerErpId: string | null,
): ReviewDecision {
    if (latest && latest.status === 'open') {
        const ownerChanged = ownerErpId !== null && ownerErpId !== latest.ownerErpId;
        if (latest.untried && (!pending || ownerChanged)) return { kind: 'close' };
        if (latest.sendStatus === 'queued' || latest.sendStatus === 'sent') {
            return { kind: 'skip', reason: 'in-flight' };
        }
        if (latest.sendStatus === 'failed' && latest.pendingCloses) {
            return mayRequeue(latest) ? { kind: 'requeue' } : { kind: 'skip', reason: 'failed' };
        }
        if (latest.pendingCloses) return { kind: 'skip', reason: 'closing' };
        if (!pending || ownerChanged) return { kind: 'close' };
        if (latest.sendStatus === 'failed') {
            return mayRequeue(latest) ? { kind: 'requeue' } : { kind: 'skip', reason: 'failed' };
        }
        return { kind: 'skip', reason: 'sent-already' };
    }
    if (latest) {
        const reassigned = ownerErpId !== null && ownerErpId !== latest.ownerErpId;
        return pending && reassigned ? { kind: 'open' } : { kind: 'skip', reason: 'sent-already' };
    }
    return pending && ownerErpId ? { kind: 'open' } : { kind: 'skip', reason: 'covered' };
}
