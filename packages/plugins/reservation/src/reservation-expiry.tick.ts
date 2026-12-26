import { Logger, RequestContextService } from '@vendure/core';
import type { Injector } from '@vendure/core';

import { HeldOrderExpiryService } from './held-order-expiry.service';
import { HeldOrderWarningService } from './held-order-warning.service';
import { runReminderSweep } from './reminders/reservation-reminder-sweep';
import { ReservationExpiryService } from './reservation-expiry.service';
import { loggerCtx } from './types';

// Every step runs even if an earlier one fails: one stuck order must not stop the rest; the first error is rethrown.
export async function runExpiryTick(injector: Injector): Promise<Record<string, number>> {
    let firstError: unknown;
    const step = async <T>(work: () => Promise<T>, fallback: T): Promise<T> => {
        try {
            return await work();
        } catch (error) {
            firstError ??= error;
            return fallback;
        }
    };
    const reserves = await step(
        () => injector.get(ReservationExpiryService).expireDueReservations(),
        0,
    );
    const held = await step(() => injector.get(HeldOrderExpiryService).expireDue(), {
        cancelled: 0,
        refused: 0,
    });
    const warned = await step(() => injector.get(HeldOrderWarningService).warnDue(), 0);
    const reminders = await step(
        async () => {
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            return runReminderSweep(injector, ctx);
        },
        { prepaidReleased: 0, digests: 0 },
    );
    const expired = reserves + held.cancelled;
    if (expired > 0) Logger.verbose(`Expired ${expired} due reservation(s)`, loggerCtx);
    if (firstError !== undefined) throw firstError;
    return { expired, heldRefused: held.refused, cancelWarned: warned, ...reminders };
}
