import { UserInputError } from '@vendure/core';

export const COMPOSITION_POLICIES = ['FIXED', 'DYNAMIC', 'HYBRID'] as const;
export type CompositionPolicy = (typeof COMPOSITION_POLICIES)[number];

export function assertCompositionPolicy(value: string): CompositionPolicy {
    if (!(COMPOSITION_POLICIES as readonly string[]).includes(value))
        throw new UserInputError(`Unknown composition policy ${value}`);
    return value as CompositionPolicy;
}
