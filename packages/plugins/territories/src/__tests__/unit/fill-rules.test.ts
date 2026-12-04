import { describe, expect, it } from 'vitest';

import { assertFillMatchesPreview, assertFillSize, FILL_CEILING } from '../../fill-rules';
import { TERRITORY_ERROR_CODES } from '../../territory-errors';

const codeOf = (run: () => void): unknown => {
    try {
        run();
    } catch (error) {
        return (error as { extensions?: { code?: string } }).extensions?.code;
    }
    return null;
};

describe('fill rules', () => {
    it('accepts a confirm whose count equals the preview', () => {
        expect(() => assertFillMatchesPreview(3, 3)).not.toThrow();
    });

    it('refuses a confirm when the set changed since the preview', () => {
        expect(codeOf(() => assertFillMatchesPreview(3, 4))).toBe(
            TERRITORY_ERROR_CODES.fillSetChanged,
        );
    });

    it('accepts up to the ceiling and refuses an empty fill and one over it', () => {
        expect(codeOf(() => assertFillSize(FILL_CEILING))).toBeNull();
        expect(codeOf(() => assertFillSize(0))).toBe(TERRITORY_ERROR_CODES.fillNothing);
        expect(codeOf(() => assertFillSize(FILL_CEILING + 1))).toBe(
            TERRITORY_ERROR_CODES.fillOverCeiling,
        );
    });
});
