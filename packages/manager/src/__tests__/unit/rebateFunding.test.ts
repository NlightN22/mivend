import { describe, expect, it } from 'vitest';

import { emptyFunding, fundingFormFrom, fundingToInput } from '../../utils/rebateFunding';

describe('funding form', () => {
    it('sends nothing stated as nulls and the attribute as set', () => {
        expect(fundingToInput(emptyFunding())).toEqual({
            belowFloorAllowed: false,
            fundingOwnPercent: null,
            fundingSupplierPercent: null,
        });
    });

    it('reads shares with a comma and round-trips a stored document', () => {
        const form = fundingFormFrom({
            belowFloorAllowed: true,
            fundingOwnPercent: 12.5,
            fundingSupplierPercent: 87.5,
        });
        expect(fundingToInput(form)).toEqual({
            belowFloorAllowed: true,
            fundingOwnPercent: 12.5,
            fundingSupplierPercent: 87.5,
        });
        expect(fundingToInput({ ...emptyFunding(), fundingOwn: '33,5' })?.fundingOwnPercent).toBe(
            33.5,
        );
    });

    it.each([
        ['abc', ''],
        ['101', ''],
        ['40', '50'],
    ])('is unreadable for %s and %s', (own, supplier) => {
        expect(
            fundingToInput({ ...emptyFunding(), fundingOwn: own, fundingSupplier: supplier }),
        ).toBeUndefined();
    });
});
