export const SUBJECT_TYPES = ['counterparty', 'partner', 'product', 'order'] as const;
export type SubjectType = (typeof SUBJECT_TYPES)[number];

export const SLICE_CONTEXTS = [
    'partner',
    'counterparty',
    'contract',
    'territory',
    'channel',
    'product',
    'order',
    'sales_history',
    'commitment',
    'finance',
    'organization',
] as const;
export type SliceContext = (typeof SLICE_CONTEXTS)[number];

export type SliceValueType = 'string' | 'number' | 'date' | 'id' | 'boolean' | 'enum';
export type Freshness = 'live' | 'daily' | 'snapshot';
export type MissingMeaning = 'no_match' | 'match' | 'unknown';
export type ScopeMode = 'dynamic' | 'frozen';
export type GroupOperator = 'AND' | 'OR';
export type CriterionResult = 'matched' | 'not_matched' | 'unknown';

// The criterion kind that selects every subject; an empty scope is refused instead of meaning "all".
export const ALL_SLICE_KEY = 'all';

export interface CriterionNode {
    sliceKey: string;
    operator: string;
    value: unknown;
    exclude: boolean;
}

export interface GroupNode {
    operator: GroupOperator;
    criteria: CriterionNode[];
    groups: GroupNode[];
}

export interface CriterionReport {
    sliceKey: string;
    operator: string;
    exclude: boolean;
    result: CriterionResult;
    reason: string;
}

export const MAX_GROUP_DEPTH = 2;
export const MAX_CRITERIA = 30;
export const MAX_GROUPS = 20;
export const PREVIEW_CAP = 10_000;
export const PREVIEW_SAMPLE = 20;
export const MAX_FROZEN_MEMBERS = 20_000;
export const QUERY_TIMEOUT_MS = 15_000;
