import type { RequestContext } from '@vendure/core';
import type { ApprovalReasonCode } from 'shared';

import type { ApprovalState } from '../../approval-state';
import type { NewResultRow, RequestRow, ResultStore, ResultTx } from '../../result-store';
import { IDEMPOTENCY_KEY, ORDER_UUID } from './approval-event';

export class MemoryStore implements ResultStore {
    requests: Array<
        RequestRow & { idempotencyKey: string; outcome?: string; outcomeReason?: string | null }
    > = [];
    results: NewResultRow[] = [];
    order: { state: ApprovalState; reason: string | null; detail?: string | null } = {
        state: 'AWAITING_APPROVAL',
        reason: null,
    };
    holds: ApprovalReasonCode[] = [];
    private queue: Promise<unknown> = Promise.resolve();

    addRequest(
        version: number,
        status: RequestRow['status'],
        approvalId: string | null,
        approvalType = 'credit.limit-exceeded',
        cancel: { key: string; reason: string } | null = null,
    ): void {
        this.requests.push({
            id: this.requests.length + 1,
            uuid: `req-${this.requests.length + 1}`,
            orderId: 7,
            orderUuid: ORDER_UUID,
            approvalType,
            version,
            status,
            approvalId,
            idempotencyKey: IDEMPOTENCY_KEY,
            cancelKey: cancel?.key ?? null,
            cancelReason: cancel?.reason ?? null,
        });
    }
    private find(approvalId: string, causationId?: string) {
        return (
            this.requests
                .filter(
                    r =>
                        r.approvalId === approvalId ||
                        r.idempotencyKey === causationId ||
                        (r.cancelKey !== null && r.cancelKey === causationId),
                )
                .sort((a, b) => b.version - a.version)[0] ?? null
        );
    }
    async findOrderId(
        _c: RequestContext,
        approvalId: string,
        causationId?: string,
    ): Promise<number | null> {
        return this.find(approvalId, causationId)?.orderId ?? null;
    }
    async insertResult(_c: RequestContext, row: NewResultRow): Promise<boolean> {
        if (this.results.some(r => r.eventId === row.eventId)) return false;
        this.results.push(row);
        return true;
    }
    inOrderLock<T>(
        _c: RequestContext,
        _id: number,
        work: (tx: ResultTx) => Promise<T>,
    ): Promise<T> {
        const run = this.queue.then(() => work(this.tx()));
        this.queue = run.catch(() => undefined);
        return run;
    }
    private tx(): ResultTx {
        return {
            findRequest: async (a, c) => this.find(a, c),
            currentVersion: async (_u, type) =>
                Math.max(...this.requests.filter(r => r.approvalType === type).map(r => r.version)),
            latestRequests: async () =>
                this.requests
                    .filter(r => r.cancelKey === null)
                    .map(r => ({
                        approvalType: r.approvalType,
                        version: r.version,
                        status: r.status,
                        outcome: r.outcome ?? null,
                        outcomeReason: r.outcomeReason ?? null,
                        httpStatus: null,
                        lastError: null,
                    })),
            holds: async () => this.holds,
            insertResult: row => this.insertResult({} as RequestContext, row),
            completeRequest: async input => {
                const r = this.requests.find(x => x.id === input.id)!;
                if (r.status === 'completed') return false;
                Object.assign(r, {
                    status: 'completed',
                    approvalId: input.approvalId,
                    outcome: input.outcome,
                    outcomeReason: input.reason,
                });
                return true;
            },
            orderApprovalState: async () => this.order.state,
            writeOrderState: async (_id, state, reason, detail) =>
                void (this.order = { state, reason, detail }),
        };
    }
}
