import { describe, expect, it } from 'vitest';

import { isCalendarDay, isEnabledOn } from '../../notification-type-rules';

describe('isEnabledOn', () => {
    it('sends nothing without a date', () => {
        expect(isEnabledOn(null, '2026-12-01')).toBe(false);
        expect(isEnabledOn(undefined, '2026-12-01')).toBe(false);
    });
    it('sends nothing before the date and from the date on', () => {
        expect(isEnabledOn('2026-12-02', '2026-12-01')).toBe(false);
        expect(isEnabledOn('2026-12-01', '2026-12-01')).toBe(true);
        expect(isEnabledOn('2026-11-01', '2026-12-01')).toBe(true);
    });
});

describe('isCalendarDay', () => {
    it('accepts only real days', () => {
        expect(isCalendarDay('2026-12-01')).toBe(true);
        expect(isCalendarDay('2026-02-30')).toBe(false);
        expect(isCalendarDay('12/01/2026')).toBe(false);
    });
});
