import { ScheduledTask } from '@vendure/core';
import { cronEveryMs } from 'shared';

import { runExpiryTick } from './reservation-expiry.tick';
import { EXPIRY_POLL_INTERVAL_DEFAULT } from './types';
import type { ReservationPluginOptions } from './types';

// Use ScheduledTask, not BullMQ: runs only in the worker process and is DB-locked by default
// Registered via DefaultSchedulerPlugin in vendure-config.ts; admin API toggles it and runs on demand
export function createReservationExpiryTask(options: ReservationPluginOptions): ScheduledTask {
    const everyMs = options.expiryPollIntervalMs ?? EXPIRY_POLL_INTERVAL_DEFAULT;
    return new ScheduledTask({
        id: 'reservation-expiry',
        description:
            'Expires reservations past their end, cancels expired held orders, releases long overdue prepaid reserves and sends reserve reminders.',
        schedule: cronEveryMs(everyMs),
        execute: ({ injector }) => runExpiryTick(injector),
    });
}
