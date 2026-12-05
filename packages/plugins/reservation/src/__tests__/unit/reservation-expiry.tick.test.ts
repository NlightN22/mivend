import { RequestContextService } from '@vendure/core';
import type { Injector } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';

import { HeldOrderExpiryService } from '../../held-order-expiry.service';
import { PrepaidReleaseService } from '../../reminders/prepaid-release.service';
import { ReservationDigestService } from '../../reminders/reservation-digest.service';
import { ReservationReminderService } from '../../reminders/reservation-reminder.service';
import { ReservationExpiryService } from '../../reservation-expiry.service';
import { runExpiryTick } from '../../reservation-expiry.tick';

describe('runExpiryTick', () => {
    it('runs every later step when the expiry sweeps fail, then rethrows the first error', async () => {
        const held = vi.fn().mockRejectedValue(new Error('held failed'));
        const release = vi.fn().mockResolvedValue(1);
        const record = vi.fn().mockResolvedValue(undefined);
        const deliver = vi.fn().mockResolvedValue(2);
        const services = new Map<unknown, unknown>([
            [
                ReservationExpiryService,
                { expireDueReservations: vi.fn().mockRejectedValue(new Error('one stuck order')) },
            ],
            [HeldOrderExpiryService, { expireDue: held }],
            [RequestContextService, { create: vi.fn().mockResolvedValue({}) }],
            [PrepaidReleaseService, { releaseDue: release }],
            [ReservationReminderService, { recordDue: record }],
            [ReservationDigestService, { deliver }],
        ]);
        const injector = { get: (token: unknown) => services.get(token) } as unknown as Injector;

        await expect(runExpiryTick(injector)).rejects.toThrow('one stuck order');

        for (const step of [held, release, record, deliver]) expect(step).toHaveBeenCalledTimes(1);
    });
});
