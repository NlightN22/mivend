import { te, tr } from './lazyLabels';

// Kinds and dimensions are reference rows the server sends by code; the client translates them, the server name only for an unknown code.
export const kindLabel = (code: string, serverName: string): string =>
    te(`planningModels.kind.${code}`) ? tr(`planningModels.kind.${code}`) : serverName;

export const dimensionLabel = (code: string, serverName: string): string =>
    te(`planningModels.dimension.${code}`) ? tr(`planningModels.dimension.${code}`) : serverName;

export const POLICIES = ['FIXED', 'DYNAMIC', 'HYBRID'] as const;

export const policyLabel = (code: string): string =>
    te(`planningModels.policy.${code}`) ? tr(`planningModels.policy.${code}`) : code;

export const granularityLabel = (code: string): string =>
    te(`planningModels.granularity.${code}`) ? tr(`planningModels.granularity.${code}`) : code;
