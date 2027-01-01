import { GraphQLError } from 'graphql';

// Stable codes of the refusals the portal explains to the person.
export const TERRITORY_ERROR_CODES = {
    notInTeam: 'TERRITORY_ADMINISTRATOR_NOT_IN_TEAM',
    unknownDepartment: 'TERRITORY_UNKNOWN_DEPARTMENT',
    channelInactive: 'TERRITORY_CHANNEL_INACTIVE',
    cannotBeAssignee: 'TERRITORY_CANNOT_BE_ASSIGNEE',
    territoryInactive: 'TERRITORY_INACTIVE',
    fillNothing: 'TERRITORY_FILL_NOTHING',
    fillSetChanged: 'TERRITORY_FILL_SET_CHANGED',
    fillProductRefused: 'TERRITORY_FILL_PRODUCT_REFUSED',
    rangeGainNothing: 'TERRITORY_RANGE_GAIN_NOTHING',
    rangeGainChanged: 'TERRITORY_RANGE_GAIN_CHANGED',
    positionDateInvalid: 'TERRITORY_POSITION_DATE_INVALID',
    positionHolderUnchanged: 'TERRITORY_POSITION_HOLDER_UNCHANGED',
    positionNotHeld: 'TERRITORY_POSITION_NOT_HELD',
    positionNotVisible: 'TERRITORY_POSITION_NOT_VISIBLE',
    holderInAnotherPosition: 'TERRITORY_HOLDER_IN_ANOTHER_POSITION',
    headRequired: 'TERRITORY_HEAD_REQUIRED',
    headNotAllowed: 'TERRITORY_HEAD_NOT_ALLOWED',
    responsibleRequired: 'TERRITORY_RESPONSIBLE_REQUIRED',
    productScopeNotFound: 'PRODUCT_SCOPE_NOT_FOUND',
    productScopeRetired: 'PRODUCT_SCOPE_RETIRED',
    productScopeNoDraft: 'PRODUCT_SCOPE_NO_DRAFT',
    productScopeVersionStale: 'PRODUCT_SCOPE_VERSION_STALE',
    productScopeRuleInvalid: 'PRODUCT_SCOPE_RULE_INVALID',
    productScopeVersionNotPublished: 'PRODUCT_SCOPE_VERSION_NOT_PUBLISHED',
    productScopeInUse: 'PRODUCT_SCOPE_IN_USE',
    productRuleScopeConflict: 'PRODUCT_RULE_SCOPE_CONFLICT',
    partnerHasPrimary: 'PARTNER_ALREADY_HAS_PRIMARY_TERRITORY',
} as const;

const MESSAGES: Record<keyof typeof TERRITORY_ERROR_CODES, string> = {
    notInTeam: 'The administrator is not in your team',
    unknownDepartment: 'Unknown department',
    channelInactive: 'The sales segment is not active',
    cannotBeAssignee: 'The administrator cannot be the assignee of a territory',
    territoryInactive: 'The territory is not active',
    fillNothing: 'No counterparty can be added by this filter',
    fillSetChanged: 'The set changed since the preview: preview again',
    fillProductRefused: 'The product territory cannot take these counterparties',
    rangeGainNothing: 'The range has no gained products to apply',
    rangeGainChanged: 'The gain changed since the preview: preview again',
    positionDateInvalid:
        'The change must start today or later and after the current holder started',
    positionHolderUnchanged: 'The person already holds the position',
    positionNotHeld: 'The position is already vacant',
    positionNotVisible: 'The position is outside your area',
    holderInAnotherPosition: 'The person holds another position on that day',
    headRequired: 'A territory needs a head',
    headNotAllowed:
        'Only a holder of the right to assign territory heads may name or change the head',
    responsibleRequired: 'A territory needs a responsible person',
    productScopeNotFound: 'The product scope was not found',
    productScopeRetired: 'The product scope is retired',
    productScopeNoDraft: 'The product scope has no draft to publish',
    productScopeVersionStale: 'The draft changed: reload the product scope',
    productScopeRuleInvalid: 'A product scope needs valid rows with at least one include row',
    productScopeVersionNotPublished: 'Only a published version of a product scope can be pinned',
    productScopeInUse: 'The product scope is used by territory rules: move or close them first',
    productRuleScopeConflict:
        'A territory rule either has its own conditions or pins a product scope, and a pinned rule cannot exclude',
    partnerHasPrimary: 'The partner already has a primary territory',
};

export class TerritoryRefusalError extends GraphQLError {
    constructor(
        reason: keyof typeof TERRITORY_ERROR_CODES,
        message = MESSAGES[reason],
        extensions: Record<string, unknown> = {},
    ) {
        super(message, { extensions: { ...extensions, code: TERRITORY_ERROR_CODES[reason] } });
    }
}
