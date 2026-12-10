import { RequestContextService, ScheduledTask } from '@vendure/core';

import { PartnerSyncService } from './partner-sync.service';

// Every 5 minutes; the real spacing is the interval in the global settings, and a missing group keeps it off.
const EVERY_FIVE_MINUTES = '*/5 * * * *';

export function createPartnerSyncTask(): ScheduledTask {
    return new ScheduledTask({
        id: 'partner-sync',
        description: 'Creates partners for new counterparties of the configured group.',
        schedule: EVERY_FIVE_MINUTES,
        execute: async ({ injector }) => {
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            return { ...(await injector.get(PartnerSyncService).run(ctx)) };
        },
    });
}
