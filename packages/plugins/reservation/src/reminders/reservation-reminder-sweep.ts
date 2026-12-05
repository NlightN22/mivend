import type { Injector, RequestContext } from '@vendure/core';

import { PrepaidReleaseService } from './prepaid-release.service';
import { ReservationDigestService } from './reservation-digest.service';
import { ReservationReminderService } from './reservation-reminder.service';

// Runs after the expiry sweep, so a reserve it expires is not reported as still held; each step runs even if one fails.
export async function runReminderSweep(
    injector: Injector,
    ctx: RequestContext,
): Promise<{ prepaidReleased: number; digests: number }> {
    let firstError: unknown;
    const step = async (work: () => Promise<number | void>): Promise<number> => {
        try {
            return (await work()) ?? 0;
        } catch (error) {
            firstError ??= error;
            return 0;
        }
    };
    const prepaidReleased = await step(() => injector.get(PrepaidReleaseService).releaseDue(ctx));
    await step(() => injector.get(ReservationReminderService).recordDue(ctx));
    const digests = await step(() => injector.get(ReservationDigestService).deliver(ctx));
    if (firstError !== undefined) throw firstError;
    return { prepaidReleased, digests };
}
