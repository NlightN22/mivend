import { PartnerRefusalError } from '../partner-errors';
import { riskRank, worseOf, type RiskLevel } from './risk-levels';

export const DURATION_KEYS = {
    min: 'duration.min-days',
    max: 'duration.max-days',
    default: 'duration.default-days',
} as const;

export interface RiskRuleRow {
    ruleKey: string;
    value: string;
}

export type ExpertSetBy = 'manager' | 'security';

export interface RiskStateValues {
    calculatedLevel: RiskLevel;
    expertLevel: RiskLevel | null;
    expertUntil: string | null;
    expertSetBy: ExpertSetBy | null;
    effectiveLevel: RiskLevel;
}

export interface DurationLimits {
    min: number;
    max: number;
    default: number;
}

const DAY_MS = 86_400_000;

export function durationLimits(rows: readonly RiskRuleRow[]): DurationLimits {
    const read = (key: string): number => {
        const row = rows.find(r => r.ruleKey === key);
        const value = row ? Number(row.value) : NaN;
        if (!Number.isInteger(value) || value < 1) {
            throw new PartnerRefusalError('riskDurationRulesMissing');
        }
        return value;
    };
    const limits = {
        min: read(DURATION_KEYS.min),
        max: read(DURATION_KEYS.max),
        default: read(DURATION_KEYS.default),
    };
    if (limits.min > limits.max || limits.default < limits.min || limits.default > limits.max) {
        throw new PartnerRefusalError('riskDurationRulesMissing');
    }
    return limits;
}

export function addDays(day: string, days: number): string {
    return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

// A missing end date takes the default duration, so a raise always ends.
export function raiseEnd(today: string, until: string | null, limits: DurationLimits): string {
    if (until === null) return addDays(today, limits.default);
    const days = Math.round((Date.parse(until) - Date.parse(today)) / DAY_MS);
    if (!Number.isFinite(days) || days < limits.min || days > limits.max) {
        throw new PartnerRefusalError('riskDurationOutOfRange', {
            minDays: limits.min,
            maxDays: limits.max,
        });
    }
    return until;
}

// Raising applies at once and is temporary: the expert level carries the end date.
export function planRaise(
    state: RiskStateValues,
    level: RiskLevel,
    end: string,
    setBy: ExpertSetBy,
): RiskStateValues {
    if (riskRank(level) <= riskRank(state.effectiveLevel)) {
        throw new PartnerRefusalError('riskNotARaise');
    }
    const kept = state.expertLevel !== null && state.expertSetBy === 'security';
    return {
        ...state,
        expertLevel: level,
        expertUntil: end,
        expertSetBy: kept ? 'security' : setBy,
        effectiveLevel: level,
    };
}

// Only a person lowers, and never below what the calculated or the running expert level says.
export function planLower(
    state: RiskStateValues,
    level: RiskLevel,
    bySecurity: boolean,
): RiskStateValues {
    if (state.expertLevel !== null && state.expertSetBy === 'security' && !bySecurity) {
        throw new PartnerRefusalError('riskLowerSecurityRaise');
    }
    if (riskRank(level) >= riskRank(state.effectiveLevel)) {
        throw new PartnerRefusalError('riskNotALowering');
    }
    if (riskRank(level) < riskRank(state.calculatedLevel)) {
        throw new PartnerRefusalError('riskLowerBelowInputs');
    }
    const keepExpert =
        state.expertLevel !== null && riskRank(level) > riskRank(state.calculatedLevel);
    return {
        ...state,
        expertLevel: keepExpert ? level : null,
        expertUntil: keepExpert ? state.expertUntil : null,
        expertSetBy: keepExpert ? state.expertSetBy : null,
        effectiveLevel: level,
    };
}

// A re-run never lowers the effective level: only a person does.
export function planRecalculation(state: RiskStateValues, calculated: RiskLevel): RiskStateValues {
    return {
        ...state,
        calculatedLevel: calculated,
        effectiveLevel: worseOf(state.effectiveLevel, calculated, state.expertLevel),
    };
}

// The expert level ends and the effective level returns to the calculated one.
export function planExpiry(state: RiskStateValues, today: string): RiskStateValues | null {
    if (state.expertLevel === null || state.expertUntil === null || state.expertUntil >= today) {
        return null;
    }
    return {
        ...state,
        expertLevel: null,
        expertUntil: null,
        expertSetBy: null,
        effectiveLevel: state.calculatedLevel,
    };
}
