import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

// A row that never left ends here; one the service may know is cancelled by the sender.
export async function withdrawTermOutbox(
    connection: TransactionalConnection,
    ctx: RequestContext,
    requestId: number,
    version: number,
): Promise<void> {
    await ctxQuery(
        connection,
        ctx,
        `UPDATE external_reservation_approval_request
            SET "cancelKey" = gen_random_uuid(), "cancelRequestedAt" = now(), "updatedAt" = now(),
                status = CASE WHEN status IN ('queued', 'failed') THEN 'completed' ELSE status END,
                outcome = CASE WHEN status IN ('queued', 'failed') THEN 'cancelled' ELSE outcome END,
                "completedAt" = CASE WHEN status IN ('queued', 'failed') THEN now() ELSE "completedAt" END,
                "cancelledAt" = CASE WHEN status IN ('queued', 'failed') THEN now() ELSE NULL END,
                "cancelNextRetryAt" = CASE WHEN status IN ('queued', 'failed') THEN NULL ELSE now() END
          WHERE "termRequestId" = $1 AND "documentVersion" = $2 AND status <> 'completed'
            AND "cancelKey" IS NULL`,
        [requestId, version],
    );
}
