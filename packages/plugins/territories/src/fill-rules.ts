import { MEMBER_BATCH_LIMIT } from './member-limits';
import { TerritoryRefusalError } from './territory-errors';

// The most one confirm adds, and so the most partner locks one transaction takes; a larger set is filled by repeating the preview and the confirm.
export const FILL_CEILING = MEMBER_BATCH_LIMIT * 4;

export function assertFillNotEmpty(expected: number): void {
    if (expected <= 0) throw new TerritoryRefusalError('fillNothing');
}

export function assertFillMatchesPreview(expected: number, actual: number): void {
    if (expected !== actual) {
        throw new TerritoryRefusalError(
            'fillSetChanged',
            `The set changed since the preview (${expected} before, ${actual} now): preview again`,
        );
    }
}

export function assertFillWithinLocked(ids: readonly number[], locked: ReadonlySet<number>): void {
    if (ids.some(id => !locked.has(id))) {
        throw new TerritoryRefusalError(
            'fillSetChanged',
            'The set changed while the confirm waited for its locks: preview again',
        );
    }
}
