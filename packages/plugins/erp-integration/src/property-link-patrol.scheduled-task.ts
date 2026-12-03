import { RequestContextService, ScheduledTask } from '@vendure/core';
import { cronEveryMs } from 'shared';

import { PropertyLinkPatrolService } from './property-link-patrol.service';
import type { ErpIntegrationPluginOptions } from './types';

const PATROL_EVERY_MS = 60_000;

// Walks the stored property sets in slices and repairs any characteristic link that differs (central hub only).
export function createPropertyLinkPatrolTask(options: ErpIntegrationPluginOptions): ScheduledTask {
    let running = false;
    return new ScheduledTask({
        id: 'erp-integration-property-link-patrol',
        description:
            'Verifies characteristic facet links against the stored property sets and repairs differences (central hub only).',
        schedule: cronEveryMs(PATROL_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            if (running) return { skipped: true };
            running = true;
            try {
                const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
                return { corrected: await injector.get(PropertyLinkPatrolService).patrol(ctx) };
            } finally {
                running = false;
            }
        },
    });
}
