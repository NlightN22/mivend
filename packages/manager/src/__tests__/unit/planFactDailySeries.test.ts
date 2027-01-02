import { describe, expect, it } from 'vitest';
import type { PlanFactDaily } from '../../api/planFactDaily';
import { attainmentPercent, buildPlanFactChart, monthDayList } from '../../api/planFactDailySeries';

const card = (over: Partial<PlanFactDaily> = {}): PlanFactDaily => ({
    state: 'OK',
    month: '2027-02',
    asOf: '2027-02-03',
    lineId: '1',
    plan: 2_800_000,
    fact: 150_000,
    lines: [],
    days: [
        { day: '2027-02-01', cumulative: 100_000 },
        { day: '2027-02-02', cumulative: 100_000 },
        { day: '2027-02-03', cumulative: 150_000 },
    ],
    ...over,
});

describe('plan against fact chart series', () => {
    it('covers the whole month and stops the fact after the last day with data', () => {
        const data = buildPlanFactChart(card());
        expect(data.days).toHaveLength(28);
        expect(data.fact.slice(0, 4)).toEqual([1000, 1000, 1500, null]);
        expect(data.fact.filter(v => v !== null)).toHaveLength(3);
    });

    it('draws the planned pace as a straight line that ends at the plan', () => {
        const data = buildPlanFactChart(card());
        expect(data.pace[0]).toBe(1000);
        expect(data.pace[27]).toBe(28_000);
    });

    it('knows the days of a leap-year month', () => {
        expect(monthDayList('2028-02')).toHaveLength(29);
    });

    it('states attainment only against a positive plan', () => {
        expect(attainmentPercent(card())).toBeCloseTo(5.357, 2);
        expect(attainmentPercent(card({ plan: 0 }))).toBeNull();
        expect(attainmentPercent(card({ fact: null }))).toBeNull();
    });
});
