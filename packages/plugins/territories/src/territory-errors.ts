import { GraphQLError } from 'graphql';

// Stable codes of the refusals the portal explains to the person.
export const TERRITORY_ERROR_CODES = {
    notInTeam: 'TERRITORY_ADMINISTRATOR_NOT_IN_TEAM',
    unknownDepartment: 'TERRITORY_UNKNOWN_DEPARTMENT',
    channelInactive: 'TERRITORY_CHANNEL_INACTIVE',
    cannotBeAssignee: 'TERRITORY_CANNOT_BE_ASSIGNEE',
} as const;

const MESSAGES: Record<keyof typeof TERRITORY_ERROR_CODES, string> = {
    notInTeam: 'The administrator is not in your team',
    unknownDepartment: 'Unknown department',
    channelInactive: 'The sales channel is not active',
    cannotBeAssignee: 'The administrator cannot be the assignee of a territory',
};

export class TerritoryRefusalError extends GraphQLError {
    constructor(reason: keyof typeof TERRITORY_ERROR_CODES) {
        super(MESSAGES[reason], { extensions: { code: TERRITORY_ERROR_CODES[reason] } });
    }
}
