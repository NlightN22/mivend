import type { RequestContext } from '@vendure/core';
import type { ApprovalReasonCode } from 'shared';

import type { ApprovalKind } from './approval-kind';

// A kind that cannot be requested but must not pass: the order waits for the manager to change or cancel it.
export async function collectHolds(
    kinds: readonly ApprovalKind[],
    ctx: RequestContext,
    orderId: number | string,
): Promise<ApprovalReasonCode[]> {
    const holds: ApprovalReasonCode[] = [];
    for (const kind of kinds) {
        const loaded = await kind.load(ctx, orderId);
        if (!loaded.required && loaded.managerDecision) holds.push(loaded.managerDecision.code);
    }
    return holds;
}
