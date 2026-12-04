import { AdminApiError } from '../api/client';

// Refusal codes of the territories server plus Vendure's own FORBIDDEN, to translation keys.
const REASONS = new Map<string, string>(
    Object.entries({
        TERRITORY_ADMINISTRATOR_NOT_IN_TEAM: 'territories.errors.notInTeam',
        TERRITORY_UNKNOWN_DEPARTMENT: 'territories.errors.unknownDepartment',
        TERRITORY_CHANNEL_INACTIVE: 'territories.errors.channelInactive',
        TERRITORY_CANNOT_BE_ASSIGNEE: 'territories.errors.cannotBeAssignee',
        FORBIDDEN: 'territories.errors.forbidden',
    }),
);

export function territoryErrorKey(error: unknown, fallback: string): string {
    const code = error instanceof AdminApiError ? error.code : undefined;
    return (code && REASONS.get(code)) || fallback;
}
