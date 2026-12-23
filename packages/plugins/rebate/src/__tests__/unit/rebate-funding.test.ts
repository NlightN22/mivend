import { describe, expect, it } from 'vitest';

import { fundingIssues } from '../../rebate-funding';

describe('fundingIssues', () => {
    it('accepts nothing stated, one share and two shares that make the whole', () => {
        expect(fundingIssues({})).toEqual([]);
        expect(fundingIssues({ fundingOwnPercent: 40 })).toEqual([]);
        expect(fundingIssues({ fundingOwnPercent: 40, fundingSupplierPercent: 60 })).toEqual([]);
    });

    it.each([
        [{ fundingOwnPercent: -1 }],
        [{ fundingSupplierPercent: 100.5 }],
        [{ fundingOwnPercent: Number.NaN }],
        [{ fundingOwnPercent: 33.333, fundingSupplierPercent: 66.667 }],
        [{ fundingOwnPercent: 40, fundingSupplierPercent: 50 }],
    ])('refuses %j', terms => {
        expect(fundingIssues(terms)).toEqual(['FUNDING_INVALID']);
    });
});
