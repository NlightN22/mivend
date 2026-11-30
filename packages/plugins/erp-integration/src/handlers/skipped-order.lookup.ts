import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import { INBOX_VERSIONS_CEILING } from '../read-ceilings';
import { isVersionNewer } from '../version-compare';
import { RETENTION_SKIP_REASON } from './order-skip-reasons';

// Orders the order-changed handler deliberately did not create. Reported only when the newest non-superseded
// order-changed row of the entity, in any status, is that processed skip; a pending newer one may still create it.
const isRetentionSkip = (row: {
    status: string;
    outcome: string | null;
    outcome_reason: string | null;
}): boolean =>
    row.status === 'processed' &&
    row.outcome === 'noop' &&
    (row.outcome_reason ?? '').endsWith(RETENTION_SKIP_REASON);

@Injectable()
export class SkippedOrderLookup {
    constructor(private readonly connection: TransactionalConnection) {}

    async skippedAsExpired(ctx: RequestContext, erpOrderIds: string[]): Promise<Set<string>> {
        if (erpOrderIds.length === 0) return new Set();
        const rows = await ctxQueryBounded<{
            entity_id: string;
            version: string;
            status: string;
            outcome: string | null;
            outcome_reason: string | null;
        }>(
            this.connection,
            ctx,
            `SELECT entity_id, version, status, outcome, outcome_reason FROM integration_inbox_event
              WHERE stream = 'order-changed' AND entity_id = ANY($1::text[])
                AND outcome IS DISTINCT FROM 'superseded'`,
            [erpOrderIds],
            INBOX_VERSIONS_CEILING,
        );
        const newest = new Map<string, (typeof rows)[number]>();
        for (const row of rows) {
            const seen = newest.get(row.entity_id);
            if (seen === undefined || isVersionNewer(row.version, seen.version)) {
                newest.set(row.entity_id, row);
            } else if (row.version === seen.version && !isRetentionSkip(row)) {
                newest.set(row.entity_id, row);
            }
        }
        return new Set([...newest.values()].filter(isRetentionSkip).map(row => row.entity_id));
    }
}
