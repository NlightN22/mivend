import { describe, expect, it } from 'vitest';

import { isDueForAutoRenewal, type RenewableContract } from '../../contract-auto-renew-rules';

const base: RenewableContract = {
    isActive: true,
    autoRenewal: true,
    renewalNoticeDays: 30,
    validTo: '2026-12-31',
    finishedOn: null,
};

describe('isDueForAutoRenewal', () => {
    it('is not due while the last refusal day (validTo - notice) is not over', () => {
        expect(isDueForAutoRenewal(base, '2026-12-01')).toBe(false);
    });

    it('is due the day after the last refusal day, until the term ends', () => {
        expect(isDueForAutoRenewal(base, '2026-12-02')).toBe(true);
        expect(isDueForAutoRenewal(base, '2026-12-31')).toBe(true);
    });

    it('leaves an ended term, a finished, inactive or non-renewing contract alone', () => {
        expect(isDueForAutoRenewal(base, '2027-01-01')).toBe(false);
        expect(isDueForAutoRenewal({ ...base, finishedOn: '2026-12-31' }, '2026-12-10')).toBe(
            false,
        );
        expect(isDueForAutoRenewal({ ...base, isActive: false }, '2026-12-10')).toBe(false);
        expect(isDueForAutoRenewal({ ...base, autoRenewal: false }, '2026-12-10')).toBe(false);
        expect(isDueForAutoRenewal({ ...base, validTo: null }, '2026-12-10')).toBe(false);
    });
});
