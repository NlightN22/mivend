import { describe, expect, it } from 'vitest';

import { localDayStart, periodBounds } from '../../sales-plan-period';

describe('periodBounds', () => {
    it('starts and ends at local midnights of the business time zone', () => {
        const { from, to } = periodBounds('2026-12-01', '2026-12-31', 'Etc/GMT-3');
        expect(from.toISOString()).toBe('2026-11-30T21:00:00.000Z');
        expect(to.toISOString()).toBe('2026-12-31T21:00:00.000Z');
    });

    it('follows a daylight saving change inside the zone', () => {
        expect(localDayStart('2026-03-29', 'Europe/Berlin').toISOString()).toBe(
            '2026-03-28T23:00:00.000Z',
        );
        expect(localDayStart('2026-03-30', 'Europe/Berlin').toISOString()).toBe(
            '2026-03-29T22:00:00.000Z',
        );
    });

    it('is plain UTC midnight in UTC', () => {
        expect(periodBounds('2026-12-01', '2026-12-01', 'UTC').to.toISOString()).toBe(
            '2026-12-02T00:00:00.000Z',
        );
    });
});
