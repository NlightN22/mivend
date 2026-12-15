import { afterEach, describe, expect, it } from 'vitest';

import { todayIso } from '../../date-today';

const savedTz = process.env.TZ;
afterEach(() => {
    if (savedTz === undefined) delete process.env.TZ;
    else process.env.TZ = savedTz;
});

describe('todayIso', () => {
    it('is the UTC day, the same day as the database CURRENT_DATE, whatever the process time zone', () => {
        process.env.TZ = 'Asia/Bangkok';
        expect(todayIso(new Date('2026-12-15T23:17:00Z'))).toBe('2026-12-15');
        process.env.TZ = 'Pacific/Auckland';
        expect(todayIso(new Date('2026-12-15T23:17:00Z'))).toBe('2026-12-15');
    });
});
