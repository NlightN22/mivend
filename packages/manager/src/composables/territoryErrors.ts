import { AdminApiError } from '../api/client';

// Refusal codes of the territories server plus Vendure's own FORBIDDEN, to translation keys.
const REASONS = new Map<string, string>(
    Object.entries({
        TERRITORY_ADMINISTRATOR_NOT_IN_TEAM: 'territories.errors.notInTeam',
        TERRITORY_UNKNOWN_DEPARTMENT: 'territories.errors.unknownDepartment',
        TERRITORY_CHANNEL_INACTIVE: 'territories.errors.channelInactive',
        TERRITORY_CANNOT_BE_ASSIGNEE: 'territories.errors.cannotBeAssignee',
        TERRITORY_INACTIVE: 'territories.errors.territoryInactive',
        TERRITORY_FILL_NOTHING: 'territories.errors.fillNothing',
        TERRITORY_FILL_SET_CHANGED: 'territories.errors.fillSetChanged',
        TERRITORY_FILL_PRODUCT_REFUSED: 'territories.errors.fillProductRefused',
        TERRITORY_RANGE_GAIN_NOTHING: 'territories.errors.rangeGainNothing',
        TERRITORY_RANGE_GAIN_CHANGED: 'territories.errors.rangeGainChanged',
        TERRITORY_POSITION_DATE_INVALID: 'territories.errors.positionDateInvalid',
        TERRITORY_POSITION_HOLDER_UNCHANGED: 'territories.errors.positionHolderUnchanged',
        TERRITORY_POSITION_NOT_HELD: 'territories.errors.positionNotHeld',
        TERRITORY_POSITION_NOT_VISIBLE: 'territories.errors.positionNotVisible',
        TERRITORY_HOLDER_IN_ANOTHER_POSITION: 'territories.errors.holderInAnotherPosition',
        TERRITORY_HEAD_REQUIRED: 'territories.errors.headRequired',
        TERRITORY_HEAD_NOT_ALLOWED: 'territories.errors.headNotAllowed',
        TERRITORY_RESPONSIBLE_REQUIRED: 'territories.errors.responsibleRequired',
        PRODUCT_SCOPE_NOT_FOUND: 'territories.errors.productScopeNotFound',
        PRODUCT_SCOPE_RETIRED: 'territories.errors.productScopeRetired',
        PRODUCT_SCOPE_NO_DRAFT: 'territories.errors.productScopeNoDraft',
        PRODUCT_SCOPE_VERSION_STALE: 'territories.errors.productScopeVersionStale',
        PRODUCT_SCOPE_RULE_INVALID: 'territories.errors.productScopeRuleInvalid',
        PRODUCT_SCOPE_VERSION_NOT_PUBLISHED: 'territories.errors.productScopeVersionNotPublished',
        PRODUCT_SCOPE_IN_USE: 'territories.errors.productScopeInUse',
        PRODUCT_RULE_SCOPE_CONFLICT: 'territories.errors.productRuleScopeConflict',
        PARTNER_ALREADY_HAS_PRIMARY_TERRITORY: 'territories.errors.partnerHasPrimary',
        FORBIDDEN: 'territories.errors.forbidden',
    }),
);

export function territoryErrorKey(error: unknown, fallback: string): string {
    const code = error instanceof AdminApiError ? error.code : undefined;
    return (code && REASONS.get(code)) || fallback;
}

// The territory that already holds the partner, when the server refused a second primary territory.
export function heldTerritoryName(error: unknown): string | null {
    if (!(error instanceof AdminApiError) || error.code !== 'PARTNER_ALREADY_HAS_PRIMARY_TERRITORY')
        return null;
    const name = error.extensions?.territoryName;
    return typeof name === 'string' ? name : null;
}
