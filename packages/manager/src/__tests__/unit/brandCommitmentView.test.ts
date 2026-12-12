import { describe, expect, it } from 'vitest';
import { brandCommitmentView, formatBrandAmount } from '../../utils/brandCommitmentView';

describe('brandCommitmentView', () => {
    it('reads UNKNOWN as no data, never as on plan', () => {
        expect(brandCommitmentView({ worstState: 'UNKNOWN', worstRatio: null })).toMatchObject({
            key: 'NO_DATA',
            variant: 'neutral',
            percent: null,
        });
    });

    it('maps a judged state and rounds the ratio to a percent', () => {
        expect(brandCommitmentView({ worstState: 'BEHIND', worstRatio: '0.6249' })).toMatchObject({
            key: 'BEHIND',
            variant: 'warning',
            percent: 62,
        });
    });
});

describe('formatBrandAmount', () => {
    it('formats money with the currency and volume as a plain number', () => {
        expect(formatBrandAmount('1500.000', 'amount', 'RUB', 'en-US')).toContain('1,500');
        expect(formatBrandAmount('1500.500', 'volume', 'RUB', 'en-US')).toBe('1,500.5');
    });

    it('shows money as a plain number when the contract has no currency', () => {
        expect(formatBrandAmount('1500.000', 'amount', '', 'en-US')).toBe('1,500');
    });
});
