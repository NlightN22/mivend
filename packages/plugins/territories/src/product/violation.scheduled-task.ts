import { RequestContextService, ScheduledTask } from '@vendure/core';
import { cronEveryMs } from 'shared';

import { ViolationDetectionService } from './violation-detection.service';

export const PRODUCT_VIOLATION_TASK_ID = 'territories-product-coverage';

// Central only; the detection never writes the range or the slices, it records and resolves violations.
export function createProductViolationTask(everyMs = 30 * 60_000): ScheduledTask {
    return new ScheduledTask({
        id: PRODUCT_VIOLATION_TASK_ID,
        description:
            'Compares product territory rules with the materialized range and records coverage violations (central only).',
        schedule: cronEveryMs(everyMs),
        execute: async ({ injector }) => {
            if (process.env.INSTANCE_TYPE !== 'central') return { skipped: true };
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            return injector.get(ViolationDetectionService).runAll(ctx);
        },
    });
}
