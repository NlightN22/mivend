import { ERROR_RESULT_STATUSES } from '../entities/external-approval-result.entity';

export const WAITING_THRESHOLD_SECONDS = 24 * 60 * 60;
export const PROBLEM_LIST_LIMIT = 50;

export type ApprovalProblemKind = 'FAILED_REQUEST' | 'WAITING_TOO_LONG' | 'NEEDS_MANAGER_DECISION';

export interface RequestStatusRow {
    status: string;
    outcome: string | null;
    count: number;
}

export interface ResultStatusRow {
    status: string;
    count: number;
}

export interface ApprovalProblemRow {
    kind: ApprovalProblemKind;
    orderId: number;
    orderCode: string;
    requestNumber: string | null;
    httpStatus: number | null;
    reasonCode: string | null;
    detail: string | null;
    since: Date;
}

export interface ApprovalHealth {
    requests: {
        queued: number;
        sent: number;
        accepted: number;
        notRequired: number;
        waiting: number;
        approved: number;
        rejected: number;
        returned: number;
        cancelled: number;
        failed: number;
    };
    results: { applied: number; stale: number; rejected: number; foreign: number; errors: number };
    oldestWaitingSeconds: number | null;
    problems: ApprovalProblemRow[];
    problemsTruncated: boolean;
}

function sum(rows: ReadonlyArray<{ count: number }>, pick: (row: never) => boolean): number {
    return rows.filter(row => pick(row as never)).reduce((total, row) => total + row.count, 0);
}

export function shapeApprovalHealth(input: {
    requestRows: RequestStatusRow[];
    resultRows: ResultStatusRow[];
    oldestWaitingSeconds: number | null;
    problemRows: ApprovalProblemRow[];
}): ApprovalHealth {
    const byStatus = (status: string): number =>
        sum(input.requestRows, (r: RequestStatusRow) => r.status === status);
    const completed = (outcome: string): number =>
        sum(
            input.requestRows,
            (r: RequestStatusRow) => r.status === 'completed' && r.outcome === outcome,
        );
    const resultCount = (status: string): number =>
        sum(input.resultRows, (r: ResultStatusRow) => r.status === status);
    const errors = sum(input.resultRows, (r: ResultStatusRow) =>
        (ERROR_RESULT_STATUSES as readonly string[]).includes(r.status),
    );
    return {
        requests: {
            queued: byStatus('queued'),
            sent: byStatus('sent'),
            accepted: byStatus('accepted'),
            notRequired: byStatus('not-required'),
            waiting: byStatus('accepted'),
            approved: completed('approved'),
            rejected: completed('rejected'),
            returned: completed('returned'),
            cancelled: completed('cancelled'),
            failed: byStatus('failed'),
        },
        results: {
            applied: resultCount('applied'),
            stale: resultCount('stale'),
            rejected: resultCount('rejected'),
            foreign: resultCount('foreign'),
            errors,
        },
        oldestWaitingSeconds: input.oldestWaitingSeconds,
        problems: input.problemRows.slice(0, PROBLEM_LIST_LIMIT),
        problemsTruncated: input.problemRows.length > PROBLEM_LIST_LIMIT,
    };
}
