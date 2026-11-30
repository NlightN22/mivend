import type { RequestContext } from '@vendure/core';

// Seam: the approvals service cancel call is not published yet; wire it here when it is.
export async function cancelOpenApprovalRequests(
    _ctx: RequestContext,
    _orderId: number,
): Promise<void> {
    return undefined;
}
