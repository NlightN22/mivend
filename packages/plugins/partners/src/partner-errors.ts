import { GraphQLError } from 'graphql';

// Stable codes of the refusals the portal explains to the person.
export const PARTNER_ERROR_CODES = {
    nameRequired: 'PARTNER_NAME_REQUIRED',
    responsibleOutOfScope: 'PARTNER_RESPONSIBLE_OUT_OF_SCOPE',
    invalidStatus: 'PARTNER_INVALID_STATUS',
    counterpartyLinked: 'PARTNER_COUNTERPARTY_ALREADY_LINKED',
    counterpartyNotLinked: 'PARTNER_COUNTERPARTY_NOT_LINKED',
    lastCounterparty: 'PARTNER_LAST_COUNTERPARTY',
    reasonRequired: 'PARTNER_REASON_REQUIRED',
    samePartner: 'PARTNER_SAME_PARTNER',
    partnerRetired: 'PARTNER_RETIRED',
    structureChanged: 'PARTNER_STRUCTURE_CHANGED',
    counterpartiesRequired: 'PARTNER_COUNTERPARTIES_REQUIRED',
    notInReview: 'PARTNER_NOT_IN_REVIEW',
    tooLarge: 'PARTNER_TOO_LARGE',
    populationChanged: 'PARTNER_POPULATION_CHANGED',
    populationEmpty: 'PARTNER_POPULATION_EMPTY',
    populationGroupUnknown: 'PARTNER_POPULATION_GROUP_UNKNOWN',
    siteLinked: 'PARTNER_SITE_ALREADY_LINKED',
    siteNotLinked: 'PARTNER_SITE_NOT_LINKED',
    siteDerived: 'PARTNER_SITE_DERIVED',
    syncGroupUnknown: 'PARTNER_SYNC_GROUP_UNKNOWN',
    syncIntervalInvalid: 'PARTNER_SYNC_INTERVAL_INVALID',
    taxIdInvalid: 'PARTNER_COUNTERPARTY_TAX_ID_INVALID',
    responsibleRequired: 'PARTNER_RESPONSIBLE_REQUIRED',
    tooManySites: 'PARTNER_TOO_MANY_SITES',
    ownerDateInvalid: 'PARTNER_OWNER_DATE_INVALID',
    ownerUnchanged: 'PARTNER_OWNER_UNCHANGED',
    ownerNotAssigned: 'PARTNER_OWNER_NOT_ASSIGNED',
    ownerUnknown: 'PARTNER_OWNER_UNKNOWN',
} as const;

const MESSAGES: Record<keyof typeof PARTNER_ERROR_CODES, string> = {
    nameRequired: 'The partner name is required',
    responsibleOutOfScope: 'The responsible manager is outside your team',
    invalidStatus: 'Unknown partner status',
    counterpartyLinked: 'The counterparty already belongs to a partner',
    counterpartyNotLinked: 'The counterparty does not belong to this partner',
    lastCounterparty: 'A partner keeps at least one counterparty',
    reasonRequired: 'The reason is required',
    samePartner: 'The source and the target are the same partner',
    partnerRetired: 'The partner was merged into another one',
    structureChanged: 'The partner structure changed meanwhile, reload and retry',
    counterpartiesRequired: 'Choose at least one counterparty',
    notInReview: 'The partner is not waiting for review',
    tooLarge: 'The partner has too many counterparties for one operation',
    populationChanged: 'The population changed since the preview, read the preview again',
    populationEmpty: 'There is nothing to populate',
    populationGroupUnknown: 'The counterparty group does not exist',
    siteLinked: 'The site already belongs to this partner',
    siteNotLinked: 'The site does not belong to this partner',
    siteDerived: 'The site belongs to this partner through its counterparty',
    syncGroupUnknown: 'The counterparty group does not exist or was deleted',
    syncIntervalInvalid: 'The interval is outside the allowed range of minutes',
    taxIdInvalid: 'The counterparty has no valid tax id, fix it in the ERP first',
    responsibleRequired: 'The responsible manager is required',
    tooManySites: 'Too many sites for one partner creation',
    ownerDateInvalid:
        'The date must be today or later and after the start of the current assignment',
    ownerUnchanged: 'The partner already has this account owner',
    ownerNotAssigned: 'The partner has no individual account owner to clear',
    ownerUnknown: 'The account owner does not exist',
};

export class PartnerRefusalError extends GraphQLError {
    constructor(reason: keyof typeof PARTNER_ERROR_CODES, facts?: Record<string, unknown>) {
        super(MESSAGES[reason], { extensions: { code: PARTNER_ERROR_CODES[reason], ...facts } });
    }
}
