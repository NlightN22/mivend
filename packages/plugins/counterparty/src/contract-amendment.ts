import { UserInputError } from '@vendure/core';

// A mivend-internal vocabulary, not an ERP enum; a limit change is written by a later slice.
export const AMENDMENT_TYPES = ['extension', 'terms-change', 'limit-change', 'other'] as const;
export type AmendmentType = (typeof AMENDMENT_TYPES)[number];

const REASON_REQUIRED: ReadonlySet<AmendmentType> = new Set(['terms-change', 'other']);
const MAX_REASON = 1000;

export interface AmendmentDiff {
    beforeValues: Record<string, unknown>;
    afterValues: Record<string, unknown>;
}

const norm = (value: unknown): unknown => (value === undefined ? null : value);

// Exactly the keys whose value differs; null when nothing changed.
export function buildAmendmentDiff(
    before: Record<string, unknown>,
    after: Record<string, unknown>,
    keys: readonly string[],
): AmendmentDiff | null {
    const diff: AmendmentDiff = { beforeValues: {}, afterValues: {} };
    for (const key of keys) {
        if (norm(before[key]) !== norm(after[key])) {
            diff.beforeValues[key] = norm(before[key]);
            diff.afterValues[key] = norm(after[key]);
        }
    }
    return Object.keys(diff.afterValues).length > 0 ? diff : null;
}

export function normalizeReason(
    type: AmendmentType,
    reason: string | null | undefined,
): string | null {
    const text = reason?.trim() || null;
    if (text === null && REASON_REQUIRED.has(type)) {
        throw new UserInputError('A reason is required for this change of contract terms');
    }
    if (text !== null && text.length > MAX_REASON) {
        throw new UserInputError(`The reason is longer than ${MAX_REASON} characters`);
    }
    return text;
}
