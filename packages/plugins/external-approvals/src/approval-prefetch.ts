import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

import { bodyHash } from './canonical-json';
import type { ApprovalBodyOptions, ApprovalKind } from './approval-kind';

export interface LatestRequest {
    version: number;
    bodyHash: string;
    cancelled: boolean;
    status: string;
}

export interface Prefetched {
    hash: string;
    facts: unknown;
}

export async function latestRequest(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderUuid: string,
    approvalType: string,
): Promise<LatestRequest | undefined> {
    const [latest] = await ctxQuery<LatestRequest[]>(
        connection,
        ctx,
        `SELECT version, "bodyHash", status, ("cancelKey" IS NOT NULL) AS cancelled FROM external_approval_request
              WHERE "orderUuid" = $1 AND "approvalType" = $2 ORDER BY version DESC LIMIT 1`,
        [orderUuid, approvalType],
    );
    return latest;
}

// A withdrawn or failed version cannot be resubmitted: the same body goes out as the next version.
export const isUnchanged = (latest: LatestRequest | undefined, hash: string): boolean =>
    latest?.bodyHash === hash && !latest.cancelled && latest.status !== 'failed';

// Outside the lock and the transaction: enrichment never waits for, or breaks, the approval transaction.
export async function prefetchEnriched(
    connection: TransactionalConnection,
    ctx: RequestContext,
    kinds: readonly ApprovalKind[],
    orderId: number | string,
    skipTypes: ReadonlySet<string>,
    options: ApprovalBodyOptions,
    explicitPrepayment: boolean,
): Promise<Map<string, Prefetched>> {
    const found = new Map<string, Prefetched>();
    for (const kind of kinds) {
        if (!kind.enrich || skipTypes.has(kind.approvalType)) continue;
        const loaded = await kind.load(ctx, orderId, explicitPrepayment);
        if (!loaded.required) continue;
        const hash = bodyHash(kind.buildBody(loaded.facts, 0, options));
        const latest = await latestRequest(connection, ctx, loaded.orderUuid, kind.approvalType);
        if (isUnchanged(latest, hash)) continue;
        found.set(kind.approvalType, {
            hash,
            facts: await kind.enrich(ctx, loaded.facts, options),
        });
    }
    return found;
}
