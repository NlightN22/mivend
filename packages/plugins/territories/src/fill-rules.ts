import { MEMBER_BATCH_LIMIT } from './territory-member.service';
import { TerritoryRefusalError } from './territory-errors';

export const FILL_CEILING = MEMBER_BATCH_LIMIT * 20;

export function assertFillSize(addable: number): void {
    if (addable === 0) throw new TerritoryRefusalError('fillNothing');
    if (addable > FILL_CEILING) {
        throw new TerritoryRefusalError(
            'fillOverCeiling',
            `The filter adds ${addable} counterparties, at most ${FILL_CEILING} at once: narrow it`,
        );
    }
}

export function assertFillMatchesPreview(expected: number, actual: number): void {
    if (expected !== actual) {
        throw new TerritoryRefusalError(
            'fillSetChanged',
            `The set changed since the preview (${expected} before, ${actual} now): preview again`,
        );
    }
}
