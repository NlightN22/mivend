import { describe, expect, it } from 'vitest';

import {
    emptyFunding,
    fundingFormFrom,
    fundingSharesFormFrom,
    fundingSharesToInput,
    fundingToInput,
} from '../../utils/rebateFunding';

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

describe('funding shares alone', () => {
    it('round-trips a stored pair, one share and none', () => {
        const read = (own: number | null, supplier: number | null) =>
            fundingSharesToInput(
                fundingSharesFormFrom({ fundingOwnPercent: own, fundingSupplierPercent: supplier }),
            );
        expect(read(30, 70)).toEqual({ fundingOwnPercent: 30, fundingSupplierPercent: 70 });
        expect(read(null, 25)).toEqual({ fundingOwnPercent: null, fundingSupplierPercent: 25 });
        expect(read(null, null)).toEqual({ fundingOwnPercent: null, fundingSupplierPercent: null });
    });
});
