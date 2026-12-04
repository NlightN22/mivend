import { GraphQLError } from 'graphql';

// Stable codes of the refusals the portal explains to the person.
export const TERRITORY_ERROR_CODES = {
    notInTeam: 'TERRITORY_ADMINISTRATOR_NOT_IN_TEAM',
    unknownDepartment: 'TERRITORY_UNKNOWN_DEPARTMENT',
    channelInactive: 'TERRITORY_CHANNEL_INACTIVE',
    cannotBeAssignee: 'TERRITORY_CANNOT_BE_ASSIGNEE',
    territoryInactive: 'TERRITORY_INACTIVE',
    fillNothing: 'TERRITORY_FILL_NOTHING',
    fillOverCeiling: 'TERRITORY_FILL_OVER_CEILING',
    fillSetChanged: 'TERRITORY_FILL_SET_CHANGED',
    fillProductRefused: 'TERRITORY_FILL_PRODUCT_REFUSED',
} as const;

const MESSAGES: Record<keyof typeof TERRITORY_ERROR_CODES, string> = {
    notInTeam: 'The administrator is not in your team',
    unknownDepartment: 'Unknown department',
    channelInactive: 'The sales channel is not active',
    cannotBeAssignee: 'The administrator cannot be the assignee of a territory',
    territoryInactive: 'The territory is not active',
    fillNothing: 'No counterparty can be added by this filter',
    fillOverCeiling: 'The filter adds too many counterparties at once: narrow it',
    fillSetChanged: 'The set changed since the preview: preview again',
    fillProductRefused: 'The product territory cannot take these counterparties',
};

export class TerritoryRefusalError extends GraphQLError {
    constructor(reason: keyof typeof TERRITORY_ERROR_CODES, message = MESSAGES[reason]) {
        super(message, { extensions: { code: TERRITORY_ERROR_CODES[reason] } });
    }
}
