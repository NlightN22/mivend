import type { RequestContext } from '@vendure/core';

export const APPROVAL_CAUSE_ADAPTERS = Symbol('APPROVAL_CAUSE_ADAPTERS');

export type CauseVerdict = { remains: false } | { remains: true; causes: string[] };

export interface OpenApprovalRequest {
    approvalType: string;
    orderUuid: string;
    body: Record<string, unknown>;
}

// One adapter per approval kind whose cause can vanish before a decision; it judges with the placement's own check code.
export interface ApprovalCauseAdapter {
    readonly approvalType: string;
    // Human phrase (Russian, by owner decision) sent as the cancel reason when the cause is gone.
    readonly cancelReason: string;
    // Called under the order approval lock; must fail closed (remains) when it cannot judge.
    evaluate(
        ctx: RequestContext,
        orderId: number,
        request: OpenApprovalRequest,
    ): Promise<CauseVerdict>;
}
