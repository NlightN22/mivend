// The server names why a fact is missing in a few fixed phrases; each has its own text, an unknown one the general one.
const KEYS: Record<string, string> = {
    'unsupported filter': 'unsupportedFilter',
    'empty slice set': 'emptySliceSet',
    'no fact source': 'noFactSource',
    'active units not available': 'activeUnitsUnavailable',
    'no analytics right': 'noAnalyticsRight',
    'mixed currencies': 'mixedCurrencies',
    'fact request too large': 'requestTooLarge',
    'analytics unavailable': 'analyticsUnavailable',
    'sales basis only': 'salesBasisOnly',
    'other currency': 'otherCurrency',
    'no cost': 'noCost',
    'manager level unavailable': 'managerLevelUnavailable',
};

export const factReasonKey = (reason: string | null): string =>
    `salesPlans.fact.reason.${(reason && KEYS[reason]) || 'unknown'}`;

export const FACT_REASONS = Object.keys(KEYS);
