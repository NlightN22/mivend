import { describe, expect, it } from 'vitest';

import {
    addDaysIso,
    daysLeft,
    forecastRatio,
    forecastWarningDue,
    monthStart,
    daysInPeriod,
    type Evaluation,
    evaluate,
    graceDays,
    needsClientReminder,
    needsManagerReminder,
    repeatDue,
    snapshotStale,
    tailWindow,
} from '../../commitment-evaluation';

const year = { from: '2026-01-01', to: '2026-12-31' };
const forty = { from: '2026-03-01', to: '2026-04-09' };

describe('period arithmetic', () => {
    it('counts both ends and handles the leap day and the year boundary', () => {
        expect(daysInPeriod(year.from, year.to)).toBe(365);
        expect(daysInPeriod('2028-01-01', '2028-12-31')).toBe(366);
        expect(daysInPeriod(forty.from, forty.to)).toBe(40);
        expect(daysInPeriod('2028-02-28', '2028-03-01')).toBe(3);
        expect(addDaysIso('2026-12-31', 1)).toBe('2027-01-01');
        expect(addDaysIso('2028-02-28', 1)).toBe('2028-02-29');
    });

    it('graces a quarter of the period, at most 30 days', () => {
        expect(graceDays(40)).toBe(10);
        expect(graceDays(365)).toBe(30);
        expect(graceDays(120)).toBe(30);
        expect(graceDays(100)).toBe(25);
    });

    it('starts the trailing window 90 days back but never before the period', () => {
        expect(tailWindow('2026-01-01', '2026-06-30')).toEqual({
            from: '2026-04-02',
            to: '2026-06-30',
            days: 90,
        });
        expect(tailWindow('2026-06-01', '2026-06-30').days).toBe(30);
    });
});

describe('judgement of a 40-day commitment (target 400)', () => {
    const at = (today: string, consumed: number, target = 400): Evaluation =>
        evaluate({ target, consumed, tailConsumed: null, ...forty, today });

    it('does not judge inside the grace and judges from day 10', () => {
        expect(at('2026-03-09', 0)).toMatchObject({
            level: 'GRACE',
            ratio: null,
            unreachable: false,
        });
        expect(at('2026-03-10', 0).level).not.toBe('GRACE');
    });

    it('plans linearly: day 10 of 40 is a quarter of the target', () => {
        expect(at('2026-03-10', 100)).toMatchObject({
            planToDate: 100,
            ratio: 1,
            level: 'ON_TRACK',
        });
    });

    it('splits the levels at 0.7 and 0.5; exceeding the plan is fine', () => {
        expect(at('2026-03-10', 69).level).toBe('BEHIND');
        expect(at('2026-03-10', 70).level).toBe('ON_TRACK');
        expect(at('2026-03-10', 49).level).toBe('CRITICAL');
        expect(at('2026-03-10', 50).level).toBe('BEHIND');
        expect(at('2026-03-10', 900).level).toBe('ON_TRACK');
    });

    it('judges the last day against the whole target', () => {
        expect(at('2026-04-09', 400)).toMatchObject({
            planToDate: 400,
            ratio: 1,
            unreachable: false,
        });
    });
});

describe('judgement of a 12-month commitment (target 3650)', () => {
    const at = (
        today: string,
        consumed: number,
        tailConsumed: number | null,
        period = year,
    ): Evaluation => evaluate({ target: 3650, consumed, tailConsumed, ...period, today });

    it('is in grace for the first 29 days of a year and judged from day 30', () => {
        expect(at('2026-01-29', 0, 0).level).toBe('GRACE');
        expect(at('2026-01-30', 0, 0).level).not.toBe('GRACE');
    });

    it('takes the pace from the trailing window of a long period', () => {
        const ev = at('2026-06-30', 1000, 900);
        expect(ev.paceActual).toBeCloseTo(10, 6);
        expect(ev.projected).toBeCloseTo(1000 + 10 * (365 - 181), 6);
    });

    it('is unreachable when the needed pace is more than twice the actual one', () => {
        const slow = at('2026-06-30', 1000, 900);
        expect(slow.paceRequired).toBeCloseTo(2650 / 184, 6);
        expect(slow.unreachable).toBe(false);
        expect(at('2026-06-30', 1000, 400).unreachable).toBe(true);
        expect(at('2026-06-30', 1000, 0).unreachable).toBe(true);
    });

    it('is never unreachable once the target is met', () => {
        expect(at('2026-06-30', 3650, 0).unreachable).toBe(false);
    });

    it('uses leap-year length: a 2028 plan spreads over 366 days', () => {
        const ev = evaluate({
            target: 366,
            consumed: 0,
            tailConsumed: 0,
            from: '2028-01-01',
            to: '2028-12-31',
            today: '2028-03-01',
        });
        expect(ev.planToDate).toBe(61);
    });
});

describe('who is reminded and how often', () => {
    it('reminds the manager from BEHIND and the client only from CRITICAL', () => {
        expect(needsManagerReminder('ON_TRACK')).toBe(false);
        expect(needsManagerReminder('GRACE')).toBe(false);
        expect(needsManagerReminder('BEHIND')).toBe(true);
        expect(needsClientReminder('BEHIND')).toBe(false);
        expect(needsClientReminder('CRITICAL')).toBe(true);
    });

    it('repeats after 14 days, not before', () => {
        const now = new Date('2026-06-15T05:30:00Z');
        expect(repeatDue(null, now)).toBe(true);
        expect(repeatDue(new Date('2026-06-02T05:30:00Z'), now)).toBe(false);
        expect(repeatDue(new Date('2026-06-01T05:30:00Z'), now)).toBe(true);
    });

    it('calls a snapshot older than six hours stale', () => {
        const now = new Date('2026-06-15T12:00:00Z');
        expect(snapshotStale(new Date('2026-06-15T06:00:00Z'), now)).toBe(false);
        expect(snapshotStale(new Date('2026-06-15T05:59:00Z'), now)).toBe(true);
    });
});

describe('forecast', () => {
    it('is the projected end value over the target, and the month start is the first day', () => {
        expect(forecastRatio(220, 400)).toBe(0.55);
        expect(forecastRatio(1, 0)).toBeNull();
        expect(monthStart('2026-03-25')).toBe('2026-03-01');
        expect(daysLeft('2026-04-09', '2026-04-02')).toBe(7);
    });

    it('warns once, in the last 7 days, only a judged commitment projected below the target', () => {
        expect(forecastWarningDue('BEHIND', 0.8, 7, false)).toBe(true);
        expect(forecastWarningDue('ON_TRACK', 0.99, 0, false)).toBe(true);
        expect(forecastWarningDue('ON_TRACK', 0.8, 8, false)).toBe(false);
        expect(forecastWarningDue('ON_TRACK', 0.8, -1, false)).toBe(false);
        expect(forecastWarningDue('ON_TRACK', 1, 3, false)).toBe(false);
        expect(forecastWarningDue('GRACE', 0.5, 3, false)).toBe(false);
        expect(forecastWarningDue('BEHIND', 0.5, 3, true)).toBe(false);
    });
});
