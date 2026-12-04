import { MEMBER_BATCH_LIMIT } from './territory-member.service';
import { TerritoryRefusalError } from './territory-errors';

// The most one confirm adds; a larger set is filled by repeating the preview and the confirm.
export const FILL_CEILING = MEMBER_BATCH_LIMIT * 20;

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
