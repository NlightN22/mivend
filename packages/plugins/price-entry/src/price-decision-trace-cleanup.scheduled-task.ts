import { RequestContextService, ScheduledTask } from '@vendure/core';

import { PriceDecisionTraceCleanupService } from './price-decision-trace-cleanup.service';

// 04:10 every day.
const DAILY = '10 4 * * *';

export function createPriceDecisionTraceCleanupTask(): ScheduledTask {
    return new ScheduledTask({
        id: 'price-decision-trace-cleanup',
        description:
            'Deletes the stored price decisions of orders that were never placed after 90 days.',
        schedule: DAILY,
        execute: async ({ injector }) => {
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            const deleted = await injector.get(PriceDecisionTraceCleanupService).run(ctx);
            return { deleted };
        },
    });
}
