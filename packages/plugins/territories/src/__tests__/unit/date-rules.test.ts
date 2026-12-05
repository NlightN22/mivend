import { describe, expect, it } from 'vitest';
import { assertIsoDay } from 'shared';

import { assertCloseDate, findOverlap, isCurrent, overlaps, todayIso } from '../../date-rules';

const open = (validFrom: string): { validFrom: string; validTo: null } => ({
    validFrom,
    validTo: null,
});
const closed = (validFrom: string, validTo: string): { validFrom: string; validTo: string } => ({
    validFrom,
    validTo,
});

describe('date rules', () => {
    it('treats a range as half open: a transfer on one date neither gaps nor overlaps', () => {
        const old = closed('2026-01-01', '2026-03-01');
        expect(overlaps(old, open('2026-03-01'))).toBe(false);
        expect(overlaps(old, open('2026-02-28'))).toBe(true);
        expect(isCurrent(old, '2026-02-28')).toBe(true);
        expect(isCurrent(old, '2026-03-01')).toBe(false);
    });

    it('an open record overlaps every later start', () => {
        expect(overlaps(open('2026-01-01'), open('2030-01-01'))).toBe(true);
        expect(overlaps(open('2026-05-01'), closed('2026-01-01', '2026-05-01'))).toBe(false);
    });

    it('finds the overlapping record among several', () => {
        const rows = [closed('2025-01-01', '2025-06-01'), closed('2025-06-01', '2026-01-01')];
        expect(findOverlap(rows, open('2026-01-01'))).toBeUndefined();
        expect(findOverlap(rows, open('2025-12-31'))).toBe(rows[1]);
    });

    it('refuses to close an empty, backwards or already closed record', () => {
        expect(() => assertCloseDate(open('2026-01-01'), '2026-01-01')).toThrow();
        expect(() => assertCloseDate(open('2026-01-01'), '2025-12-31')).toThrow();
        expect(() => assertCloseDate(closed('2026-01-01', '2026-02-01'), '2026-03-01')).toThrow();
        expect(() => assertCloseDate(open('2026-01-01'), '2026-01-02')).not.toThrow();
    });

    it('accepts only real calendar days', () => {
        expect(assertIsoDay('2026-02-28', 'd')).toBe('2026-02-28');
        expect(() => assertIsoDay('2026-02-30', 'd')).toThrow();
        expect(() => assertIsoDay('26-02-01', 'd')).toThrow();
    });

    it('formats today as a day', () => {
        expect(todayIso(new Date('2026-05-04T12:00:00Z'))).toMatch(/^2026-05-0[45]$/);
    });
});
