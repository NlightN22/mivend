export const DEFAULT_GRACE_DAYS = 7;
export const DEFAULT_ESCALATION_DAYS = 7;

export interface TerritorySettings {
    graceDays: number;
    escalationDays: number;
}

export type EscalationLevel = 0 | 1 | 2;

const positiveDays = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : fallback;

export function readTerritorySettings(
    customFields: { [key: string]: unknown } | null | undefined,
): TerritorySettings {
    return {
        graceDays: positiveDays(customFields?.territoryUnassignedGraceDays, DEFAULT_GRACE_DAYS),
        escalationDays: positiveDays(
            customFields?.territoryUnassignedEscalationDays,
            DEFAULT_ESCALATION_DAYS,
        ),
    };
}

// Level 1 notifies the department head after the grace period, level 2 the general director a further period later.
export function escalationLevel(daysWithout: number, settings: TerritorySettings): EscalationLevel {
    if (daysWithout >= settings.graceDays + settings.escalationDays) return 2;
    return daysWithout >= settings.graceDays ? 1 : 0;
}
