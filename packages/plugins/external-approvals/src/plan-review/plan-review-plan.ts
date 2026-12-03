export interface ReviewTaskState {
    status: 'open' | 'closed';
    ownerErpId: string;
    sendStatus: 'idle' | 'queued' | 'sent' | 'failed';
    pendingCloses: boolean;
}

export type ReviewDecision =
    | { kind: 'open' }
    | { kind: 'close' }
    | { kind: 'requeue' }
    | { kind: 'skip'; reason: 'sent-already' | 'covered' | 'closing' | 'in-flight' };

// What one pass does for one (change, plan) pair, from its latest task row and whether the change is still pending.
export function planReview(
    latest: ReviewTaskState | null,
    pending: boolean,
    ownerErpId: string | null,
): ReviewDecision {
    if (latest && latest.status === 'open') {
        if (latest.sendStatus === 'queued' || latest.sendStatus === 'sent') {
            return { kind: 'skip', reason: 'in-flight' };
        }
        if (latest.pendingCloses && latest.sendStatus !== 'failed') {
            return { kind: 'skip', reason: 'closing' };
        }
        const ownerChanged = ownerErpId !== null && ownerErpId !== latest.ownerErpId;
        if (!pending || ownerChanged) return { kind: 'close' };
        return latest.sendStatus === 'failed' && !latest.pendingCloses
            ? { kind: 'requeue' }
            : { kind: 'skip', reason: 'sent-already' };
    }
    if (latest) {
        const reassigned = ownerErpId !== null && ownerErpId !== latest.ownerErpId;
        return pending && reassigned ? { kind: 'open' } : { kind: 'skip', reason: 'sent-already' };
    }
    return pending && ownerErpId ? { kind: 'open' } : { kind: 'skip', reason: 'covered' };
}
