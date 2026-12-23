import { describe, expect, it } from 'vitest';

import { pieceWeightKg } from '../utils/pieceWeight';

describe('pieceWeightKg', () => {
    it('divides the sales unit weight by the pieces it holds', () => {
        expect(pieceWeightKg({ unitWeightKg: 20, unitRatioToBase: 1 })).toBe(20);
        expect(pieceWeightKg({ unitWeightKg: 0.3, unitRatioToBase: 5 })).toBeCloseTo(0.06);
    });

    it('is null when the weight or the ratio is unknown', () => {
        expect(pieceWeightKg({ unitWeightKg: 20, unitRatioToBase: null })).toBeNull();
        expect(pieceWeightKg({ unitWeightKg: null, unitRatioToBase: 1 })).toBeNull();
        expect(pieceWeightKg({ unitWeightKg: 20, unitRatioToBase: 0 })).toBeNull();
        expect(pieceWeightKg(undefined)).toBeNull();
    });
});
