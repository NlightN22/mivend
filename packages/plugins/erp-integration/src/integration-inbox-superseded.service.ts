import { Injectable } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import { ctxQuery, isNewerVersion } from 'shared';

const CANDIDATES_PER_RUN = 1000;

export const SUPERSEDED_FAILURE_REASON = 'failure closed: the same or a newer version was applied';

interface Candidate {
    id: string;
    version: string;
    applied: string[];
}

// A dead-lettered row whose entity later got its version (or a newer one) applied holds nothing to recover.
@Injectable()
export class IntegrationInboxSupersededService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly requestContextService: RequestContextService,
    ) {}

    async resolveSupersededFailures(): Promise<number> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const candidates = await ctxQuery<Candidate[]>(
            this.connection,
            ctx,
            `SELECT f.id, f.version, a.applied
               FROM integration_inbox_event f
              CROSS JOIN LATERAL (
                    SELECT array_agg(n.version) AS applied FROM integration_inbox_event n
                     WHERE n.stream = f.stream AND n.entity_id = f.entity_id
                       AND n.status = 'processed' AND n.outcome = 'applied'
                       AND n.created_at > f.created_at) a
              WHERE f.status = 'failed' AND a.applied IS NOT NULL
              ORDER BY f.updated_at DESC, f.id DESC
              LIMIT $1`,
            [CANDIDATES_PER_RUN],
        );
        const ids = candidates
            .filter(c => c.applied.some(version => !isNewerVersion(c.version, version)))
            .map(c => c.id);
        if (ids.length === 0) return 0;
        const [rows] = await ctxQuery<[Array<{ id: string }>]>(
            this.connection,
            ctx,
            `UPDATE integration_inbox_event
                SET status = 'resolved', outcome_reason = $2
              WHERE id = ANY($1::bigint[]) AND status = 'failed'
          RETURNING id`,
            [ids, SUPERSEDED_FAILURE_REASON],
        );
        return rows.length;
    }
}
