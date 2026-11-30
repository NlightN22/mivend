import type { RequestContext, TransactionalConnection } from '@vendure/core';
import type { ApprovalReasonCode } from 'shared';
import { ctxQuery } from 'shared';

import type { ApprovalState } from './approval-state';
import { LATEST_REQUESTS_SQL } from './latest-requests.sql';
import { computeOrderApproval } from './order-approval-aggregate';
import type { KindRequestSnapshot } from './order-approval-aggregate';
import { writeOrderApprovalState } from './order-approval-state';

interface StoredApproval {
    state: ApprovalState;
    reason: string | null;
    detail: string | null;
}

// Writes the aggregate of the request rows and the holds; the caller holds the order lock.
export async function settleOrderApproval(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderId: number | string,
    holds: readonly ApprovalReasonCode[],
    force: boolean,
): Promise<void> {
    const [stored] = await ctxQuery<StoredApproval[]>(
        connection,
        ctx,
        `SELECT "customFieldsApprovalstate" AS state, "customFieldsApprovalreason" AS reason,
                "customFieldsApprovaldetail" AS detail FROM "order" WHERE id = $1`,
        [orderId],
    );
    if (!stored || (!force && holds.length === 0 && stored.state === 'NOT_REQUIRED')) return;
    const requests = await ctxQuery<KindRequestSnapshot[]>(connection, ctx, LATEST_REQUESTS_SQL, [
        orderId,
    ]);
    const next = computeOrderApproval(requests, { holds });
    if (next.state === stored.state && next.reason === stored.reason) return;
    await writeOrderApprovalState(connection, ctx, orderId, next.state, next.reason, next.detail);
}
