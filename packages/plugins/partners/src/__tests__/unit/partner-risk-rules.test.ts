import { describe, expect, it } from 'vitest';

import { calculateLevel, thresholdsOrdered } from '../../risk/risk-calculation';
import { worseOf } from '../../risk/risk-levels';
import {
    addDays,
    durationLimits,
    planExpiry,
    planLower,
    planRaise,
    planRecalculation,
    raiseEnd,
    type RiskRuleRow,
    type RiskStateValues,
} from '../../risk/risk-rules';

const rules: RiskRuleRow[] = [
    { ruleKey: 'duration.min-days', value: '7' },
    { ruleKey: 'duration.max-days', value: '90' },
    { ruleKey: 'duration.default-days', value: '30' },
    { ruleKey: 'utilization.medium', value: '70' },
    { ruleKey: 'utilization.high', value: '90' },
    { ruleKey: 'overdue.medium', value: '10' },
    { ruleKey: 'overdue.high', value: '30' },
];
const low: RiskStateValues = {
    calculatedLevel: 'low',
    expertLevel: null,
    expertUntil: null,
    expertSetBy: null,
    effectiveLevel: 'low',
};

describe('worse-of resolution', () => {
    it('is never better than either input', () => {
        expect(worseOf('low', 'high')).toBe('high');
        expect(worseOf('medium', null)).toBe('medium');
        expect(worseOf()).toBe('low');
    });
});

describe('duration limits come from the rule rows', () => {
    it('reads min, max and default; a missing or inconsistent row refuses', () => {
        expect(durationLimits(rules)).toEqual({ min: 7, max: 90, default: 30 });
        expect(() => durationLimits([])).toThrow();
        expect(() =>
            durationLimits(
                rules.map(r => (r.ruleKey === 'duration.min-days' ? { ...r, value: '99' } : r)),
            ),
        ).toThrow();
    });

    it('takes the default without an end date and refuses one outside min..max', () => {
        const limits = durationLimits(rules);
        expect(raiseEnd('2027-01-01', null, limits)).toBe('2027-01-31');
        expect(raiseEnd('2027-01-01', addDays('2027-01-01', 7), limits)).toBe('2027-01-08');
        expect(raiseEnd('2027-01-01', addDays('2027-01-01', 90), limits)).toBe('2027-04-01');
        expect(() => raiseEnd('2027-01-01', addDays('2027-01-01', 6), limits)).toThrow();
        expect(() => raiseEnd('2027-01-01', addDays('2027-01-01', 91), limits)).toThrow();
    });

    it('follows changed rows, not a constant', () => {
        const wider = rules.map(r =>
            r.ruleKey === 'duration.max-days' ? { ...r, value: '120' } : r,
        );
        expect(raiseEnd('2027-01-01', addDays('2027-01-01', 100), durationLimits(wider))).toBe(
            '2027-04-11',
        );
    });
});

describe('raise now, lower by a person', () => {
    it('a raise applies at once with an end date and must be worse than the effective level', () => {
        const raised = planRaise(low, 'high', '2027-01-31', 'manager');
        expect(raised).toMatchObject({ effectiveLevel: 'high', expertLevel: 'high' });
        expect(() => planRaise(raised, 'medium', '2027-01-31', 'manager')).toThrow();
        expect(() => planRaise(raised, 'high', '2027-01-31', 'manager')).toThrow();
    });

    it('a lowering never goes below the calculated level and keeps the expert end', () => {
        const state = {
            ...low,
            calculatedLevel: 'medium' as const,
            effectiveLevel: 'high' as const,
            expertLevel: 'high' as const,
            expertUntil: '2027-02-01',
        };
        expect(() => planLower(state, 'low', false)).toThrow();
        expect(planLower(state, 'medium', false)).toMatchObject({
            effectiveLevel: 'medium',
            expertLevel: null,
            expertUntil: null,
        });
        expect(() => planLower(state, 'high', false)).toThrow();
    });

    it('a calculation re-run never lowers what a person has not lowered', () => {
        const high = { ...low, calculatedLevel: 'high' as const, effectiveLevel: 'high' as const };
        expect(planRecalculation(high, 'low').effectiveLevel).toBe('high');
        expect(planRecalculation(low, 'medium').effectiveLevel).toBe('medium');
    });
});

describe('expiry', () => {
    const raised = planRaise(
        { ...low, calculatedLevel: 'medium', effectiveLevel: 'medium' },
        'high',
        '2027-01-31',
        'manager',
    );

    it('returns the effective level to the calculated one after the end date, once', () => {
        expect(planExpiry(raised, '2027-01-31')).toBeNull();
        const ended = planExpiry(raised, '2027-02-01');
        expect(ended).toMatchObject({ effectiveLevel: 'medium', expertLevel: null });
        expect(planExpiry(ended as RiskStateValues, '2027-02-02')).toBeNull();
    });
});

describe('calculated level from the decision table', () => {
    it('takes the worst level of the met thresholds', () => {
        expect(calculateLevel({ utilizationPercent: 50, overduePercent: 0 }, rules)).toBe('low');
        expect(calculateLevel({ utilizationPercent: 75, overduePercent: 0 }, rules)).toBe('medium');
        expect(calculateLevel({ utilizationPercent: 75, overduePercent: 35 }, rules)).toBe('high');
        expect(calculateLevel({ utilizationPercent: null, overduePercent: null }, rules)).toBe(
            'low',
        );
    });

    it('returns null without threshold rows so the stored level is kept', () => {
        expect(calculateLevel({ utilizationPercent: 99, overduePercent: 99 }, [])).toBeNull();
    });
});

describe('security raise and threshold order', () => {
    it('a security raise is lowered only by security and stays security when a manager raises over it', () => {
        const raised = planRaise(low, 'medium', '2027-01-31', 'security');
        expect(raised.expertSetBy).toBe('security');
        expect(() => planLower(raised, 'low', false)).toThrow();
        expect(planLower(raised, 'low', true)).toMatchObject({
            effectiveLevel: 'low',
            expertSetBy: null,
        });
        expect(planRaise(raised, 'high', '2027-01-31', 'manager').expertSetBy).toBe('security');
        expect(planRaise(low, 'high', '2027-01-31', 'manager').expertSetBy).toBe('manager');
    });

    it('expiry clears who set the expert level', () => {
        const raised = planRaise(low, 'high', '2027-01-31', 'security');
        expect(planExpiry(raised, '2027-02-01')).toMatchObject({ expertSetBy: null });
    });

    it('medium must stay strictly below high per figure', () => {
        const set = (key: string, value: string): RiskRuleRow[] =>
            rules.map(r => (r.ruleKey === key ? { ...r, value } : r));
        expect(thresholdsOrdered(rules)).toBe(true);
        expect(thresholdsOrdered(set('utilization.medium', '90'))).toBe(false);
        expect(thresholdsOrdered(set('overdue.high', '5'))).toBe(false);
        expect(thresholdsOrdered(rules.filter(r => r.ruleKey !== 'overdue.high'))).toBe(true);
    });
});
