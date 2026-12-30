import { describe, expect, it } from 'vitest';

import { assertValidLegal, normalizeLegal } from '../../contract-legal-fields';

describe('normalizeLegal', () => {
    it('trims, turns a blank into null and leaves an absent field out', () => {
        expect(
            normalizeLegal({ signerName: '  A. Signer ', noticeEmail: '  ', signedOn: null }),
        ).toEqual({
            signerName: 'A. Signer',
            noticeEmail: null,
            signedOn: null,
        });
    });
});

describe('normalizeLegal VAT', () => {
    it('writes the rate with two decimals so it equals what the column returns', () => {
        expect(normalizeLegal({ vatRatePercent: '20' }).vatRatePercent).toBe('20.00');
        expect(normalizeLegal({ vatRatePercent: '7.5' }).vatRatePercent).toBe('7.50');
    });
});

describe('assertValidLegal', () => {
    it('accepts a complete valid set', () => {
        expect(() =>
            assertValidLegal({
                signingChannel: 'portal',
                signedOn: '2026-12-30',
                vatRatePercent: '20.00',
                noticeEmail: 'legal@example.com',
            }),
        ).not.toThrow();
    });

    it.each([
        [{ signingChannel: 'fax' }, /signing channel/],
        [{ signedOn: '2026-13-01' }, /valid date/],
        [{ vatRatePercent: '120' }, /VAT/],
        [{ vatRatePercent: '1.234' }, /VAT/],
        [{ noticeEmail: 'not-an-address' }, /e-mail/],
        [{ signerName: 'x'.repeat(201) }, /too long/],
    ])('refuses %j', (values, message) => {
        expect(() => assertValidLegal(values)).toThrow(message);
    });
});
