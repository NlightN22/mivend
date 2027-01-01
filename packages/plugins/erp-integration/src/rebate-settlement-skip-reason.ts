import type { RequestContext, TransactionalConnection } from '@vendure/core';

import { ctxQueryBounded } from 'shared';

// The latest outbox row of a settlement decides: a later rebuilt event (pending, published) clears an earlier skip.
export async function latestSkipReasons(
    connection: TransactionalConnection,
    ctx: RequestContext,
    settlementUuids: string[],
): Promise<Map<string, string>> {
    if (settlementUuids.length === 0) return new Map();
    const rows = await ctxQueryBounded<{
        uuid: string;
        status: string;
        reason: string | null;
    }>(
        connection,
        ctx,
        `SELECT DISTINCT ON ("payload" ->> 'settlementUuid') "payload" ->> 'settlementUuid' AS "uuid",
                    "status", "last_error" AS "reason"
               FROM integration_outbox
              WHERE "event_type" = 'rebate-settlement.ready' AND "payload" ->> 'settlementUuid' = ANY($1::text[])
              ORDER BY "payload" ->> 'settlementUuid', "id" DESC`,
        [settlementUuids],
        settlementUuids.length,
    );
    return new Map(
        rows.filter(r => r.status === 'skipped' && r.reason).map(r => [r.uuid, r.reason as string]),
    );
}
