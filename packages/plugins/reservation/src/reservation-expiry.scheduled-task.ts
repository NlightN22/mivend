import { Logger, RequestContextService, ScheduledTask } from '@vendure/core';
import { cronEveryMs } from 'shared';

import { HeldOrderExpiryService } from './held-order-expiry.service';
import { runReminderSweep } from './reminders/reservation-reminder-sweep';
import { ReservationExpiryService } from './reservation-expiry.service';
import { EXPIRY_POLL_INTERVAL_DEFAULT, loggerCtx } from './types';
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
        execute: async ({ injector }) => {
            const reserves = await injector.get(ReservationExpiryService).expireDueReservations();
            const held = await injector.get(HeldOrderExpiryService).expireDue();
            const expired = reserves + held.cancelled;
            if (expired > 0) {
                Logger.verbose(`Expired ${expired} due reservation(s)`, loggerCtx);
            }
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            const reminders = await runReminderSweep(injector, ctx);
            return { expired, heldRefused: held.refused, ...reminders };
        },
    });
}
