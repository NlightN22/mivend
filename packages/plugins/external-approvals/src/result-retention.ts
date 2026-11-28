import { Injectable } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

export const RESULT_RETENTION_DAYS = 90;
const BATCH = 1000;

// Requests are kept; only the processed-result log is pruned, in bounded batches.
@Injectable()
export class ResultRetentionService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly requestContextService: RequestContextService,
    ) {}

    async prune(): Promise<{ deleted: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const rows = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `WITH old AS (SELECT id FROM external_approval_result
                           WHERE ((status IN ('applied', 'stale', 'rejected')
                                    AND "receivedAt" < now() - make_interval(days => $1))
                               OR (status = 'foreign' AND "receivedAt" < now() - interval '7 days'))
                           ORDER BY "receivedAt" LIMIT $2),
                  del AS (DELETE FROM external_approval_result r USING old WHERE r.id = old.id RETURNING r.id)
             SELECT id FROM del`,
            [RESULT_RETENTION_DAYS, BATCH],
        );
        return { deleted: rows.length };
    }
}
