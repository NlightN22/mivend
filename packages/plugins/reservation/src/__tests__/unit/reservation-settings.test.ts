import { describe, expect, it } from 'vitest';
import { ReservationSettings } from '../../reservation-settings';

describe('ReservationSettings', () => {
    it('falls back to the built-in defaults, independent of each other', () => {
        const settings = new ReservationSettings({});
        expect(settings.defaultReservationDays()).toBe(3);
        expect(settings.rejectedOrderReleaseDays()).toBe(3);
    });

    it('holds a checkout soft reserve for one hour by default', () => {
        expect(new ReservationSettings({}).softReservationMinutes()).toBe(60);
    });

    it('reads the reminder and safety valve periods, with defaults', () => {
        const defaults = new ReservationSettings({});
        expect(defaults.endReminderDays()).toBe(3);
        expect(defaults.prepaidReleaseAfterEndDays()).toBe(14);
        const own = new ReservationSettings({ endReminderDays: 1, prepaidReleaseAfterEndDays: 30 });
        expect(own.endReminderDays()).toBe(1);
        expect(own.prepaidReleaseAfterEndDays()).toBe(30);
    });

    it('reads both plugin options independently', () => {
        const settings = new ReservationSettings({
            defaultReservationDays: 5,
            rejectedOrderReleaseDays: 7,
        });
        expect(settings.defaultReservationDays()).toBe(5);
        expect(settings.rejectedOrderReleaseDays()).toBe(7);
    });
});
