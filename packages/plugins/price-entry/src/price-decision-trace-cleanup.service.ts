import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

export const UNPLACED_TRACE_RETENTION_DAYS = 90;
const BATCH_SIZE = 1000;

@Injectable()
export class PriceDecisionTraceCleanupService {
    constructor(private connection: TransactionalConnection) {}

    // Traces of orders still in the cart or gone (abandoned carts, deleted orders) past the retention; an order in checkout keeps its set.
    async run(
        ctx: RequestContext,
        retentionDays = UNPLACED_TRACE_RETENTION_DAYS,
        batchSize = BATCH_SIZE,
        now = new Date(),
    ): Promise<number> {
        const cutoff = new Date(now.getTime() - retentionDays * 86_400_000);
        let total = 0;
        for (;;) {
            const [{ n }] = await ctxQuery<Array<{ n: number }>>(
                this.connection,
                ctx,
                `WITH doomed AS (
                    SELECT t.id FROM price_decision_trace t
                    LEFT JOIN "order" o ON o.id = t."orderId"
                    WHERE t."createdAt" < $1
                      AND (o.id IS NULL OR (o."orderPlacedAt" IS NULL AND o.state IN ('AddingItems', 'Draft')))
                    ORDER BY t.id LIMIT $2
                 ), d AS (
                    DELETE FROM price_decision_trace WHERE id IN (SELECT id FROM doomed) RETURNING 1
                 ) SELECT count(*)::int AS n FROM d`,
                [cutoff, batchSize],
            );
            total += n;
            if (n < batchSize) return total;
        }
    }
}
