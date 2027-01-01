import { worseOf, type RiskLevel } from './risk-levels';
import type { RiskRuleRow } from './risk-rules';

export interface RiskFigures {
    utilizationPercent: number | null;
    overduePercent: number | null;
}

export const THRESHOLD_KEYS: ReadonlyArray<readonly [string, keyof RiskFigures, RiskLevel]> = [
    ['utilization.medium', 'utilizationPercent', 'medium'],
    ['utilization.high', 'utilizationPercent', 'high'],
    ['overdue.medium', 'overduePercent', 'medium'],
    ['overdue.high', 'overduePercent', 'high'],
];

// Null when no threshold row exists: the caller keeps the last stored level, never falls to low.
export function calculateLevel(
    figures: RiskFigures,
    rows: readonly RiskRuleRow[],
): RiskLevel | null {
    let seen = false;
    const found: RiskLevel[] = [];
    for (const [key, figure, level] of THRESHOLD_KEYS) {
        const row = rows.find(r => r.ruleKey === key);
        if (!row) continue;
        seen = true;
        const value = figures[figure];
        if (value !== null && value >= Number(row.value)) found.push(level);
    }
    return seen ? worseOf(...found) : null;
}

// Per figure the medium threshold lies strictly below the high one, when both rows exist.
export function thresholdsOrdered(rows: readonly RiskRuleRow[]): boolean {
    return ['utilization', 'overdue'].every(figure => {
        const medium = rows.find(r => r.ruleKey === `${figure}.medium`);
        const high = rows.find(r => r.ruleKey === `${figure}.high`);
        return !medium || !high || Number(medium.value) < Number(high.value);
    });
}
