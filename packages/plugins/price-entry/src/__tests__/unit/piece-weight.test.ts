import { describe, expect, it } from 'vitest';

import { pieceWeightKg } from '../../piece-weight';

describe('pieceWeightKg', () => {
    it('is the weight of one piece: the sales unit weight over the pieces it holds', () => {
        expect(pieceWeightKg({ unitWeightKg: 20, unitRatioToBase: 1 })).toBe(20);
        expect(pieceWeightKg({ unitWeightKg: 0.3, unitRatioToBase: 5 })).toBeCloseTo(0.06);
    });

    it.each([
        [{ unitWeightKg: null, unitRatioToBase: 1 }],
        [{ unitWeightKg: 20, unitRatioToBase: null }],
        [{ unitWeightKg: 20, unitRatioToBase: 0 }],
        [{ unitWeightKg: 0, unitRatioToBase: 1 }],
        [{ unitWeightKg: -1, unitRatioToBase: 1 }],
        [{}],
        [null],
    ])('is unknown (0), never a guess, for %j', fields => {
        expect(pieceWeightKg(fields)).toBe(0);
    });
});
