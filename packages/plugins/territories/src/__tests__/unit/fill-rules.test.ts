import { UserInputError } from '@vendure/core';
import { describe, expect, it } from 'vitest';

import { assertFillMatchesPreview, assertFillSize } from '../../fill-rules';
import { MEMBER_BATCH_LIMIT } from '../../territory-member.service';

describe('fill rules', () => {
    it('accepts a confirm whose count equals the preview', () => {
        expect(() => assertFillMatchesPreview(3, 3)).not.toThrow();
    });

    it('refuses a confirm when the set changed since the preview', () => {
        expect(() => assertFillMatchesPreview(3, 4)).toThrow(UserInputError);
    });

    it('refuses an empty fill and one over the batch limit', () => {
        expect(() => assertFillSize(0)).toThrow(/No counterparty/);
        expect(() => assertFillSize(MEMBER_BATCH_LIMIT + 1)).toThrow(/narrow/);
        expect(() => assertFillSize(MEMBER_BATCH_LIMIT)).not.toThrow();
    });
});
