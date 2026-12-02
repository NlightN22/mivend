import { RequestContextService, ScheduledTask } from '@vendure/core';
import { cronEveryMs } from 'shared';

import { PropertyRelinkQueueService } from './property-relink-queue.service';
import { INBOX_POLL_INTERVAL_DEFAULT } from './types';
import type { ErpIntegrationPluginOptions } from './types';

const DRAIN_BUDGET_MS = 50_000;

// Recomputes queued owners in batches, oldest first, within one scheduler timeout (central hub only).
export function createPropertyRelinkTask(options: ErpIntegrationPluginOptions): ScheduledTask {
    let running = false;
    const everyMs = options.inboxPollIntervalMs ?? INBOX_POLL_INTERVAL_DEFAULT;
    return new ScheduledTask({
        id: 'erp-integration-property-relink',
        description:
            'Recomputes the characteristic facet links of owners queued by a property definition change (central hub only).',
        schedule: cronEveryMs(everyMs),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            if (running) return { skipped: true };
            running = true;
            try {
                const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
                const queue = injector.get(PropertyRelinkQueueService);
                const deadline = Date.now() + DRAIN_BUDGET_MS;
                let relinked = 0;
                while (Date.now() < deadline) {
                    const done = await queue.drain(ctx);
                    if (done === 0) break;
                    relinked += done;
                }
                return { relinked };
            } finally {
                running = false;
            }
        },
    });
}
