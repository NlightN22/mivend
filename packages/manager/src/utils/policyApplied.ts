import type { PolicyKind } from './commercialPolicyForm';

export const APPLIED_MODES: readonly string[] = ['largest-benefit', 'priority', 'cap', 'stacking'];
export const APPLIED_LIMIT_TYPES: readonly string[] = ['rate-cap'];
export const KNOWN_MODES: readonly string[] = [
    'largest-benefit',
    'priority',
    'cap',
    'stacking',
    'exclusive',
    'best-deal',
    'group-exclusive',
];
export const KNOWN_LIMIT_TYPES: readonly string[] = [
    'rate-cap',
    'benefit-cap-order',
    'benefit-cap-partner',
    'benefit-cap-period',
    'total-budget',
    'application-count',
    'min-margin',
];

// The price path computes only these; the list mirrors the server's policy-enforcement rule.
export const appliedKeys = (kind: PolicyKind): readonly string[] =>
    kind === 'compatibility' ? APPLIED_MODES : APPLIED_LIMIT_TYPES;
export const knownKeys = (kind: PolicyKind): readonly string[] =>
    kind === 'compatibility' ? KNOWN_MODES : KNOWN_LIMIT_TYPES;
export const i18nGroup = (kind: PolicyKind): string =>
    kind === 'compatibility' ? 'mode' : 'limitType';
