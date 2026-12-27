import { describe, expect, it } from 'vitest';

import { priceTypeGapReason } from '../../price-type-gap.service';

describe('priceTypeGapReason', () => {
    it.each([
        [false, 'no-partner'],
        [true, 'price-type-not-set'],
    ])('partner linked %s gives %s', (hasPartner, reason) => {
        expect(priceTypeGapReason(hasPartner)).toBe(reason);
    });
});
