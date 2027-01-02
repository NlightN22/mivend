import type { PlanFactDaily } from './planFactDaily';

export interface PlanFactChartData {
    days: string[];
    // Cumulative fact in major units; null after the last day with data, so the line stops at today.
    fact: Array<number | null>;
    // The planned pace: a straight line from zero to the plan at the end of the month.
    pace: number[];
}

const MINOR = 100;

// Calendar days of the month (YYYY-MM-DD), the whole month, so the pace line reaches the plan.
export function monthDayList(month: string): string[] {
    const [year, mon] = month.split('-').map(Number);
    const count = new Date(Date.UTC(year, mon, 0)).getUTCDate();
    return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

export function buildPlanFactChart(card: PlanFactDaily): PlanFactChartData {
    const days = monthDayList(card.month);
    const cumulative = new Map(card.days.map(d => [d.day, d.cumulative]));
    const plan = card.plan ?? 0;
    return {
        days,
        fact: days.map(day => {
            const value = cumulative.get(day);
            return value === undefined ? null : value / MINOR;
        }),
        pace: days.map((_, i) => (plan * (i + 1)) / days.length / MINOR),
    };
}

// Fact as a share of the plan, in percent; null when there is no plan to compare with.
export const attainmentPercent = (card: PlanFactDaily): number | null =>
    card.plan && card.plan > 0 && card.fact !== null ? (card.fact / card.plan) * 100 : null;
