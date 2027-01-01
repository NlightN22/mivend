import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQueryBounded, getRawManyBounded } from 'shared';

import { IntegrationInboxEvent } from './entities/integration-inbox-event.entity';
import type { IntegrationInboxEventStatus } from './entities/integration-inbox-event.entity';
import type { InboundStream } from './types';

export interface IntegrationInboxNoopByStream {
    stream: string;
    count: number;
    lastReason: string | null;
}

export interface IntegrationInboxBacklogByStream {
    stream: InboundStream;
    pending: number;
    processing: number;
    failed: number;
    dependencyMissing: number;
    replayPending: number;
    oldestPendingAt: Date | null;
}

export interface FailedInboxSummaryByStream {
    stream: InboundStream;
    failedCount: number;
    oldestFailedAt: Date | null;
}

// Read models for the integration-health page (backlog and no-op counts), split from
// IntegrationInboxService so the claim/retry code stays small.
@Injectable()
export class IntegrationInboxHealthService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Unprocessed inbox rows per stream: Postgres-side backlog, deliberately a different number
    // from Kafka lag (docs/integration-health.md).
    async getBacklogByStream(ctx: RequestContext): Promise<IntegrationInboxBacklogByStream[]> {
        const rows = await getRawManyBounded<{
            stream: InboundStream;
            status: IntegrationInboxEventStatus;
            count: string;
            oldestPending: Date | null;
        }>(
            this.connection
                .getRepository(ctx, IntegrationInboxEvent)
                .createQueryBuilder('event')
                .select('event.stream', 'stream')
                .addSelect('event.status', 'status')
                .addSelect('COUNT(*)', 'count')
                .addSelect(
                    `MIN(CASE WHEN event.status = 'pending' THEN event.createdAt END)`,
                    'oldestPending',
                )
                .where('event.status IN (:...statuses)', {
                    statuses: [
                        'pending',
                        'processing',
                        'failed',
                        'dependency_missing',
                        'replay_requested',
                    ],
                })
                .groupBy('event.stream')
                .addGroupBy('event.status'),
        );

        const byStream = new Map<InboundStream, IntegrationInboxBacklogByStream>();
        for (const row of rows) {
            const entry = byStream.get(row.stream) ?? {
                stream: row.stream,
                pending: 0,
                processing: 0,
                failed: 0,
                dependencyMissing: 0,
                replayPending: 0,
                oldestPendingAt: null,
            };
            if (row.oldestPending) entry.oldestPendingAt = new Date(row.oldestPending);
            if (row.status === 'replay_requested') entry.replayPending = Number(row.count);
            else if (row.status === 'dependency_missing')
                entry.dependencyMissing = Number(row.count);
            else entry[row.status as 'pending' | 'processing' | 'failed'] = Number(row.count);
            byStream.set(row.stream, entry);
        }
        return [...byStream.values()];
    }

    // Failed rows per stream with the oldest first failure, newest-affected stream first.
    async getFailedSummaryByStream(ctx: RequestContext): Promise<FailedInboxSummaryByStream[]> {
        const rows = await getRawManyBounded<{
            stream: InboundStream;
            failedCount: string;
            oldestFailedAt: Date | null;
        }>(
            this.connection
                .getRepository(ctx, IntegrationInboxEvent)
                .createQueryBuilder('event')
                .select('event.stream', 'stream')
                .addSelect('COUNT(*)', 'failedCount')
                .addSelect('MIN(event.firstFailedAt)', 'oldestFailedAt')
                .where('event.status = :status', { status: 'failed' })
                .groupBy('event.stream')
                .orderBy('MAX(event.updatedAt)', 'DESC'),
        );
        return rows.map(row => ({
            stream: row.stream,
            failedCount: Number(row.failedCount),
            oldestFailedAt: row.oldestFailedAt ? new Date(row.oldestFailedAt) : null,
        }));
    }

    // Processed rows whose handler recorded a no-op in the last 24 h, per stream (#200).
    async getNoopSummaryByStream(ctx: RequestContext): Promise<IntegrationInboxNoopByStream[]> {
        return ctxQueryBounded<IntegrationInboxNoopByStream>(
            this.connection,
            ctx,
            `
            SELECT stream,
                   COUNT(*)::int AS count,
                   (ARRAY_AGG(outcome_reason ORDER BY processed_at DESC))[1] AS "lastReason"
            FROM integration_inbox_event
            WHERE outcome = 'noop' AND processed_at > now() - interval '24 hours'
            GROUP BY stream
        `,
        );
    }

    // Applied rows whose derived contact step was rolled back in the last 24 h, per stream (#332).
    async getContactFailureSummaryByStream(
        ctx: RequestContext,
    ): Promise<IntegrationInboxNoopByStream[]> {
        return ctxQueryBounded<IntegrationInboxNoopByStream>(
            this.connection,
            ctx,
            `
            SELECT stream,
                   COUNT(*)::int AS count,
                   (ARRAY_AGG(outcome_reason ORDER BY processed_at DESC))[1] AS "lastReason"
            FROM integration_inbox_event
            WHERE outcome = 'applied' AND outcome_reason IS NOT NULL AND outcome_reason LIKE 'contact step failed%'
              AND processed_at > now() - interval '24 hours'
            GROUP BY stream
        `,
        );
    }
}
