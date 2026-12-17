import {
    CollectionService,
    ConfigService,
    Logger,
    ScheduledTask,
    TransactionalConnection,
    isInspectableJobQueueStrategy,
} from '@vendure/core';
import { JobState, SortOrder } from '@vendure/common/lib/generated-types';
import { cronEveryMs } from 'shared';

import { collectionDataChangedSince } from './collection-data-changes';
import { failLostJobs } from './lost-sweep-recovery';
import {
    COLLECTION_FILTERS_FULL_SWEEP_MS,
    COLLECTION_FILTERS_RECOMPUTE_INTERVAL_DEFAULT,
    COLLECTION_FILTERS_SWEEP_STALE_MS,
    KAFKA_ENABLED_DEFAULT,
    loggerCtx,
} from './types';
import type { ErpIntegrationPluginOptions } from './types';

// Replaces per-product recompute disabled in KafkaConsumerBootstrapService; remove both together.
// Skips while a recent sweep is unsettled or no data changed; a job an earlier process left RUNNING is failed at once.
export function createCollectionFiltersRecomputeTask(
    options: ErpIntegrationPluginOptions,
): ScheduledTask {
    const everyMs =
        options.collectionFiltersRecomputeIntervalMs ??
        COLLECTION_FILTERS_RECOMPUTE_INTERVAL_DEFAULT;
    return new ScheduledTask({
        id: 'erp-integration-collection-filters-recompute',
        description:
            "Batches Collection filter recomputation for Kafka-driven product changes (central hub only) — see kafka-consumer-bootstrap.service.ts for why per-event recompute is disabled. Skips a tick if the previous full sweep has not finished yet (see this file's own doc comment).",
        schedule: cronEveryMs(everyMs),
        execute: async ({ injector, scheduledContext }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            if (!(options.kafkaEnabled ?? KAFKA_ENABLED_DEFAULT)) return { skipped: true };

            const lost = await failLostJobs(
                injector.get(TransactionalConnection),
                scheduledContext,
                'apply-collection-filters',
                new Date(Date.now() - process.uptime() * 1000),
            );
            if (lost.length)
                Logger.warn(
                    `Marked ${lost.length} apply-collection-filters job(s) lost at a worker restart: ${lost.join(', ')}`,
                    loggerCtx,
                );

            const staleBefore = new Date(Date.now() - COLLECTION_FILTERS_SWEEP_STALE_MS);
            const strategy = injector.get(ConfigService).jobQueueOptions.jobQueueStrategy;
            if (isInspectableJobQueueStrategy(strategy)) {
                const { totalItems } = await strategy.findMany({
                    filter: {
                        queueName: { eq: 'apply-collection-filters' },
                        isSettled: { eq: false },
                        createdAt: {
                            after: new Date(Date.now() - COLLECTION_FILTERS_SWEEP_STALE_MS),
                        },
                    },
                    take: 1,
                });
                if (totalItems > 0) {
                    Logger.warn(
                        'Skipping this tick — a previous apply-collection-filters sweep has not settled yet',
                        loggerCtx,
                    );
                    return { skipped: true, reason: 'previous sweep still running' };
                }
            }

            if (isInspectableJobQueueStrategy(strategy)) {
                const stale = await strategy.findMany({
                    filter: {
                        queueName: { eq: 'apply-collection-filters' },
                        isSettled: { eq: false },
                        createdAt: { before: staleBefore },
                    },
                    take: 1,
                });
                for (const job of stale.items) {
                    Logger.warn(
                        `Ignoring stale unsettled apply-collection-filters job ${job.id}, created ${job.createdAt?.toISOString()}`,
                        loggerCtx,
                    );
                }
            }

            if (isInspectableJobQueueStrategy(strategy)) {
                const done = await strategy.findMany({
                    filter: {
                        queueName: { eq: 'apply-collection-filters' },
                        state: { eq: JobState.COMPLETED },
                    },
                    sort: { createdAt: SortOrder.DESC },
                    take: 1,
                });
                const since = done.items[0]?.createdAt;
                if (
                    since &&
                    Date.now() - since.getTime() < COLLECTION_FILTERS_FULL_SWEEP_MS &&
                    !(await collectionDataChangedSince(
                        injector.get(TransactionalConnection),
                        scheduledContext,
                        since,
                    ))
                ) {
                    return { skipped: true, reason: 'nothing changed since the last sweep' };
                }
            }

            await injector.get(CollectionService).triggerApplyFiltersJob(scheduledContext);
            return { triggered: true };
        },
    });
}
