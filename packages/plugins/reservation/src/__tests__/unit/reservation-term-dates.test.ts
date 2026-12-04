import { describe, expect, it } from 'vitest';

import { localDate, planExtension, totalDaysFrom } from '../../term/reservation-term-dates';

const now = new Date(2026, 2, 10, 15, 0);

describe('planExtension', () => {
    it('adds whole calendar days and keeps the time of day', () => {
        const plan = planExtension(new Date(2026, 2, 12, 9, 30), '2026-03-20', now);
        expect(plan?.addedDays).toBe(8);
        expect(plan?.targetExpiresAt).toEqual(new Date(2026, 2, 20, 9, 30));
    });

    it('counts from the current end of an overdue reserve', () => {
        expect(planExtension(new Date(2026, 2, 1, 9, 0), '2026-03-11', now)?.addedDays).toBe(10);
    });

    it.each(['2026-03-12', '2026-03-11', '2026-03-09', '2026-02-30', 'soon', ''])(
        'refuses %s',
        date => {
            expect(planExtension(new Date(2026, 2, 12, 9, 0), date, now)).toBeNull();
        },
    );

    it('refuses today even after an overdue end', () => {
        expect(planExtension(new Date(2026, 2, 1), localDate(now), now)).toBeNull();
    });
});

describe('totalDaysFrom', () => {
    it('rounds stamp drift away and is at least one day', () => {
        const first = new Date(2026, 2, 1, 10, 0);
        expect(totalDaysFrom(first, new Date(2026, 2, 15, 10, 0, 5))).toBe(14);
        expect(totalDaysFrom(first, first)).toBe(1);
    });
});
