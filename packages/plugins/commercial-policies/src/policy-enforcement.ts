import type { CompatibilityRules, LimitRules, PolicyKind, PolicyRules } from './types';

export type EnforcementState = 'applied' | 'not-applied';

// What the price path does with a policy; anything it does not compute is reported as not applied.
export function enforcementOf(kind: PolicyKind, rules: PolicyRules): EnforcementState {
    if (kind === 'compatibility') {
        const { mode } = rules as CompatibilityRules;
        return mode === 'largest-benefit' || mode === 'priority' || mode === 'cap'
            ? 'applied'
            : 'not-applied';
    }
    return (rules as LimitRules).type === 'rate-cap' ? 'applied' : 'not-applied';
}
