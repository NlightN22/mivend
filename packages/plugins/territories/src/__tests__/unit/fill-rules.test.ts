import { describe, expect, it } from 'vitest';

import { assertFillMatchesPreview, assertFillNotEmpty } from '../../fill-rules';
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

    it('refuses an empty fill only: a set of any size may be confirmed', () => {
        expect(codeOf(() => assertFillNotEmpty(0))).toBe(TERRITORY_ERROR_CODES.fillNothing);
        expect(codeOf(() => assertFillNotEmpty(1_000_000))).toBeNull();
    });
});
