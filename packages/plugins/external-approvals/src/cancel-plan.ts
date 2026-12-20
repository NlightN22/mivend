import { decideRetry } from './retry-policy';
import { describeBody, isRetryableStatus } from './response-mapping';

export type CancelOutcome =
    | { kind: 'cancelled' }
    | { kind: 'finished'; outcome: string }
    | { kind: 'terminal'; httpStatus: number; error: string }
    | { kind: 'retry'; httpStatus: number | null; error: string };

export interface ClaimedCancel {
    id: number;
    orderId: number;
    approvalId: string;
    cancelKey: string;
    cancelReason: string;
    cancelRequestedAt: Date;
    cancelRetryCount: number;
}

export interface CancelPlan {
    done: boolean;
    finishedOutcome: string | null;
    retryCount: number;
    nextRetryAt: Date | null;
    error: string | null;
}

// 404 (unknown or gone) and 409 with outcome cancelled mean the approval is already cancelled.
export function mapCancelResponse(status: number, body: unknown): CancelOutcome {
    const json = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    if (status === 200) {
        return json.state === 'cancelled'
            ? { kind: 'cancelled' }
            : { kind: 'terminal', httpStatus: status, error: 'unexpected success response' };
    }
    if (status === 404) return { kind: 'cancelled' };
    if (status === 409 && typeof json.outcome === 'string') {
        return json.outcome === 'cancelled'
            ? { kind: 'cancelled' }
            : { kind: 'finished', outcome: json.outcome.slice(0, 100) };
    }
    const error = status === 401 ? 'HTTP 401' : `HTTP ${status} ${describeBody(body)}`.trim();
    return isRetryableStatus(status)
        ? { kind: 'retry', httpStatus: status, error }
        : { kind: 'terminal', httpStatus: status, error };
}

export function planCancel(
    row: Pick<ClaimedCancel, 'cancelRetryCount' | 'cancelRequestedAt'>,
    outcome: CancelOutcome,
    now: Date,
    random: () => number = Math.random,
): CancelPlan {
    const base = {
        done: false,
        finishedOutcome: null,
        retryCount: row.cancelRetryCount,
        nextRetryAt: null,
        error: null,
    };
    if (outcome.kind === 'cancelled') return { ...base, done: true };
    if (outcome.kind === 'finished') {
        return { ...base, done: true, finishedOutcome: outcome.outcome };
    }
    const attempts = row.cancelRetryCount + 1;
    if (outcome.kind === 'terminal') return { ...base, retryCount: attempts, error: outcome.error };
    const decision = decideRetry(now, row.cancelRequestedAt, attempts, random);
    if (decision.give === 'up') return { ...base, retryCount: attempts, error: outcome.error };
    return {
        ...base,
        retryCount: attempts,
        nextRetryAt: decision.nextRetryAt,
        error: outcome.error,
    };
}
