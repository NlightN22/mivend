// The server names why a fact is missing in a few fixed phrases; each has its own text, an unknown one the general one.
const KEYS: Record<string, string> = {
    'unsupported filter': 'unsupportedFilter',
    'empty slice set': 'emptySliceSet',
    'no fact source': 'noFactSource',
    'product rules by manager not supported': 'productRulesByManager',
    'no analytics right': 'noAnalyticsRight',
    'mixed currencies': 'mixedCurrencies',
    'fact request too large': 'requestTooLarge',
    'analytics unavailable': 'analyticsUnavailable',
};

export const factReasonKey = (reason: string | null): string =>
    `salesPlans.fact.reason.${(reason && KEYS[reason]) || 'unknown'}`;

export const FACT_REASONS = Object.keys(KEYS);
