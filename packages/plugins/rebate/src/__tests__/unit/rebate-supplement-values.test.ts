import { describe, expect, it } from 'vitest';

import { supplementValues, thresholdText } from '../../documents/rebate-supplement-values';

const AGREEMENT = {
    number: '1001',
    createdAt: new Date('2027-01-05T10:00:00Z'),
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    currency: 'EUR',
    metric: 'turnover',
    scaleMethod: 'whole-turnover' as const,
    scale: [
        { threshold: 100_000, ratePercent: 2 },
        { threshold: 500_050, ratePercent: 3.5 },
    ],
};

describe('supplementValues', () => {
    it('shows turnover thresholds in major units and builds one row per step', () => {
        const values = supplementValues({
            agreement: AGREEMENT,
            partnerName: 'Example Partner',
            partnerTaxId: '1',
            organization: null,
        });
        expect(values.rateScaleRows).toEqual({
            rows: [
                ['1000.00', '2'],
                ['5000.50', '3.5'],
            ],
        });
        expect(values.agreementDate).toBe('2027-01-05');
        expect(values.partnerName).toBe('Example Partner');
    });

    it('words the scale method of the agreement in both languages', () => {
        const sources = { partnerName: null, partnerTaxId: null, organization: null };
        const whole = supplementValues({ ...sources, agreement: AGREEMENT });
        const parts = supplementValues({
            ...sources,
            agreement: { ...AGREEMENT, scaleMethod: 'progressive' },
        });
        expect(whole.scaleMethodTextEn).toContain('whole turnover');
        expect(parts.scaleMethodTextEn).toContain('its own part');
        expect(parts.scaleMethodTextRu).toContain('своей части');
    });

    it('words the settlement interval in both languages and keeps the code', () => {
        const sources = { partnerName: null, partnerTaxId: null, organization: null };
        const values = supplementValues({ ...sources, agreement: AGREEMENT });
        expect([
            values.settlementInterval,
            values.settlementIntervalRu,
            values.settlementIntervalEn,
        ]).toEqual(['quarter', 'ежеквартально', 'quarterly']);
    });

    it('leaves organization values empty when there is no organization', () => {
        const values = supplementValues({
            agreement: AGREEMENT,
            partnerName: null,
            partnerTaxId: null,
            organization: null,
        });
        expect(values.organizationLegalName).toBeUndefined();
        expect(values.partnerName).toBeNull();
    });

    it('keeps growth and assortment thresholds as plain figures', () => {
        expect(thresholdText('growth', 15)).toBe('15');
        expect(thresholdText('assortment', 0)).toBe('0');
        expect(thresholdText('turnover', 5)).toBe('0.05');
    });
});
