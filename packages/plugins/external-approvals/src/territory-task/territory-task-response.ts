import type { TerritoryTaskKind } from '../entities/external-territory-task-episode.entity';
import { decideRetry } from '../retry-policy';
import { isRetryableStatus } from '../response-mapping';

export type TaskSendResult =
    | { kind: 'acked'; closedOutcome: string | null }
    | { kind: 'closed-remote'; outcome: string }
    | { kind: 'terminal'; httpStatus: number; error: string }
    | { kind: 'retry'; httpStatus: number | null; error: string };

const record = (body: unknown): Record<string, unknown> =>
    body && typeof body === 'object' ? (body as Record<string, unknown>) : {};

function describe(body: unknown): string {
    const { detail, title, message } = record(body);
    const text = [detail, title, message].find(v => typeof v === 'string');
    return typeof text === 'string' ? text.slice(0, 500) : '';
}

export function mapTaskResponse(status: number, body: unknown): TaskSendResult {
    const json = record(body);
    if (status === 200 || status === 201) {
        const outcome = typeof json.outcome === 'string' ? json.outcome : null;
        return { kind: 'acked', closedOutcome: json.state === 'closed' ? outcome : null };
    }
    if (status === 409 && typeof json.outcome === 'string') {
        return { kind: 'closed-remote', outcome: json.outcome };
    }
    const error = `HTTP ${status} ${describe(body)}`.trim();
    return isRetryableStatus(status)
        ? { kind: 'retry', httpStatus: status, error }
        : { kind: 'terminal', httpStatus: status, error };
}

export interface ClaimedEpisode {
    id: number;
    taskKind: TerritoryTaskKind;
    subjectErpId: string;
    subjectKind: 'assignee' | 'department';
    revision: number;
    idempotencyKey: string;
    pendingBody: Record<string, unknown>;
    pendingHash: string;
    pendingCloses: boolean;
    retryCount: number;
    firstFailedAt: Date | null;
}

export interface RecordPlan {
    sendStatus: 'idle' | 'queued' | 'failed';
    status: 'open' | 'closed';
    closedOutcome: string | null;
    ackedHash: string | null;
    clearPending: boolean;
    httpStatus: number | null;
    lastError: string | null;
    retryCount: number;
    nextRetryAt: Date | null;
    firstFailedAt: Date | null;
    sent: boolean;
    replan: boolean;
}

export function planRecord(row: ClaimedEpisode, result: TaskSendResult, now: Date): RecordPlan {
    const base: RecordPlan = {
        sendStatus: 'idle',
        status: 'open',
        closedOutcome: null,
        ackedHash: null,
        clearPending: true,
        httpStatus: null,
        lastError: null,
        retryCount: 0,
        nextRetryAt: null,
        firstFailedAt: null,
        sent: false,
        replan: false,
    };
    switch (result.kind) {
        case 'acked': {
            const outcome = result.closedOutcome ?? (row.pendingCloses ? 'auto-closed' : null);
            return {
                ...base,
                sent: true,
                ackedHash: row.pendingHash,
                status: outcome ? 'closed' : 'open',
                closedOutcome: outcome,
            };
        }
        case 'closed-remote':
            return {
                ...base,
                sent: true,
                status: 'closed',
                closedOutcome: result.outcome,
                httpStatus: 409,
                replan: !row.pendingCloses,
            };
        case 'terminal':
            return {
                ...base,
                sendStatus: 'failed',
                clearPending: false,
                httpStatus: result.httpStatus,
                lastError: result.error,
                retryCount: row.retryCount,
                firstFailedAt: row.firstFailedAt ?? now,
            };
        case 'retry': {
            const failedAt = row.firstFailedAt ?? now;
            const retryCount = row.retryCount + 1;
            const decision = decideRetry(now, failedAt, retryCount);
            const give = decision.give === 'up';
            return {
                ...base,
                sendStatus: give ? 'failed' : 'queued',
                clearPending: false,
                httpStatus: result.httpStatus,
                lastError: result.error,
                retryCount,
                nextRetryAt: decision.give === 'retry' ? decision.nextRetryAt : null,
                firstFailedAt: failedAt,
            };
        }
    }
}
