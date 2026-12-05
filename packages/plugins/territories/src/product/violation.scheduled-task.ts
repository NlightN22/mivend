import { RequestContextService, ScheduledTask } from '@vendure/core';
import { cronEveryMs } from 'shared';

import { ProductCoveragePassService } from './product-coverage-pass.service';

export const PRODUCT_VIOLATION_TASK_ID = 'territories-product-coverage';

// Central only: rebuilds the controlled ranges, records coverage violations and measures the uniqueness table.
export function createProductViolationTask(everyMs = 30 * 60_000): ScheduledTask {
    return new ScheduledTask({
        id: PRODUCT_VIOLATION_TASK_ID,
        description:
            'Rebuilds the controlled product ranges from today, records product coverage violations and measures the uniqueness table (central only).',
        schedule: cronEveryMs(everyMs),
        execute: async ({ injector }) => {
            if (process.env.INSTANCE_TYPE !== 'central') return { skipped: true };
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            return injector.get(ProductCoveragePassService).run(ctx);
        },
    });
}
