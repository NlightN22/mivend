import { describe, expect, it } from 'vitest';

import { AMOUNT_WINDOW_DAYS, dayWindow } from '../../customer-base/day-window';

describe('dayWindow', () => {
    it('cuts whole local days: the window ends after today and as-of is the start of today', () => {
        const w = dayWindow(new Date('2026-12-06T22:30:00Z'), 'Europe/Moscow');
        expect(w.asOf.toISOString()).toBe('2026-12-06T21:00:00.000Z');
        expect(w.to.toISOString()).toBe('2026-12-07T21:00:00.000Z');
        expect(w.from.toISOString()).toBe('2026-09-08T21:00:00.000Z');
        expect(w.to.getTime() - w.from.getTime()).toBe(AMOUNT_WINDOW_DAYS * 86_400_000);
    });

    it('is the same for every request of one day, so the service cache answers the next pages', () => {
        const morning = dayWindow(new Date('2026-12-06T01:00:00Z'), 'UTC');
        const evening = dayWindow(new Date('2026-12-06T23:59:00Z'), 'UTC');
        expect(evening).toEqual(morning);
    });
});
