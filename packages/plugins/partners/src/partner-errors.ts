import { GraphQLError } from 'graphql';

// Stable codes of the refusals the portal explains to the person.
export const PARTNER_ERROR_CODES = {
    nameRequired: 'PARTNER_NAME_REQUIRED',
    responsibleOutOfScope: 'PARTNER_RESPONSIBLE_OUT_OF_SCOPE',
    unknownPriceType: 'PARTNER_UNKNOWN_PRICE_TYPE',
    counterpartyLinked: 'PARTNER_COUNTERPARTY_ALREADY_LINKED',
    counterpartyNotLinked: 'PARTNER_COUNTERPARTY_NOT_LINKED',
    lastCounterparty: 'PARTNER_LAST_COUNTERPARTY',
} as const;

const MESSAGES: Record<keyof typeof PARTNER_ERROR_CODES, string> = {
    nameRequired: 'The partner name is required',
    responsibleOutOfScope: 'The responsible manager is outside your team',
    unknownPriceType: 'Unknown price type',
    counterpartyLinked: 'The counterparty already belongs to a partner',
    counterpartyNotLinked: 'The counterparty does not belong to this partner',
    lastCounterparty: 'A partner keeps at least one counterparty',
};

export class PartnerRefusalError extends GraphQLError {
    constructor(reason: keyof typeof PARTNER_ERROR_CODES) {
        super(MESSAGES[reason], { extensions: { code: PARTNER_ERROR_CODES[reason] } });
    }
}
