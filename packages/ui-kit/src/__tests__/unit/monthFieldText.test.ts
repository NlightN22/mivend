import { describe, expect, it } from 'vitest';

import {
    currentMonth,
    isMonthAllowed,
    isoToDisplay,
    maskMonth,
    monthNames,
    parseMaskedMonth,
} from '../../components/MvMonthField/monthFieldText';

describe('month field text', () => {
    it('shows an ISO year-month as MM.YYYY and nothing for no value', () => {
        expect(isoToDisplay('2027-03')).toBe('03.2027');
        expect(isoToDisplay('')).toBe('');
    });

    it('masks typed digits', () => {
        expect(maskMonth('032027')).toBe('03.2027');
        expect(maskMonth('0')).toBe('0');
        expect(maskMonth('03a20')).toBe('03.20');
    });

    it('parses only a real month', () => {
        expect(parseMaskedMonth('03.2027')).toBe('2027-03');
        expect(parseMaskedMonth('13.2027')).toBeNull();
        expect(parseMaskedMonth('00.2027')).toBeNull();
        expect(parseMaskedMonth('03.20')).toBeNull();
    });

    it('checks the bounds, an empty bound is open', () => {
        expect(isMonthAllowed('2027-03', '2027-01', '2027-12')).toBe(true);
        expect(isMonthAllowed('2026-12', '2027-01')).toBe(false);
        expect(isMonthAllowed('2028-01', '', '2027-12')).toBe(false);
        expect(isMonthAllowed('2028-01')).toBe(true);
    });

    it('names months in the active language', () => {
        expect(monthNames('en-GB')[0]).toBe('Jan');
        expect(monthNames('ru-RU')[2].toLowerCase()).toContain('мар');
        expect(monthNames('en-GB')).toHaveLength(12);
    });

    it('takes the current month from the local date', () => {
        expect(currentMonth(new Date(2027, 0, 2))).toBe('2027-01');
    });
});
