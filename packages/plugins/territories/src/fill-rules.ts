import { UserInputError } from '@vendure/core';

import { MEMBER_BATCH_LIMIT } from './territory-member.service';

export function assertFillSize(addable: number): void {
    if (addable === 0) throw new UserInputError('No counterparty can be added by this filter');
    if (addable > MEMBER_BATCH_LIMIT) {
        throw new UserInputError(
            `The filter adds ${addable} counterparties, at most ${MEMBER_BATCH_LIMIT} at once: narrow it`,
        );
    }
}

export function assertFillMatchesPreview(expected: number, actual: number): void {
    if (expected !== actual) {
        throw new UserInputError(
            `The set changed since the preview (${expected} before, ${actual} now): preview again`,
        );
    }
}
