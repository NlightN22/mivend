import { describe, expect, it } from 'vitest';
import {
    partnerRebateLink,
    registerLastSettlement,
    registerRateView,
} from '../../utils/rebateRegisterView';
import { searchCondition } from '../../api/rebateRegister';

describe('registerRateView', () => {
    it('is unknown, not zero, before the first accrual', () => {
        expect(registerRateView({ currentRatePercent: null, currentStep: null })).toBeNull();
    });

    it('keeps a known 0% rate below the first step without a step number', () => {
        expect(registerRateView({ currentRatePercent: 0, currentStep: null })).toEqual({
            ratePercent: 0,
            step: null,
        });
    });

    it('counts steps from one for people', () => {
        expect(registerRateView({ currentRatePercent: 3, currentStep: 1 })).toEqual({
            ratePercent: 3,
            step: 2,
        });
    });
});

describe('registerLastSettlement', () => {
    it('is empty until a settlement exists', () => {
        expect(
            registerLastSettlement({
                lastSettlementNumber: null,
                lastSettlementPeriodFrom: null,
                lastSettlementPeriodTo: null,
                lastSettlementAmount: null,
            }),
        ).toBeNull();
    });

    it('carries the number, the period and the amount', () => {
        expect(
            registerLastSettlement({
                lastSettlementNumber: '2002',
                lastSettlementPeriodFrom: '2027-04-01',
                lastSettlementPeriodTo: '2027-06-30',
                lastSettlementAmount: 18000,
            }),
        ).toEqual({ number: '2002', from: '2027-04-01', to: '2027-06-30', amount: 18000 });
    });
});

describe('partnerRebateLink', () => {
    it('opens the finance tab of the partner card', () => {
        expect(partnerRebateLink('42')).toBe('/partners/42?tab=finance');
        expect(partnerRebateLink(null)).toBeNull();
    });
});

describe('searchCondition', () => {
    it('reads digits as a document number and text as a partner name', () => {
        expect(searchCondition(' 1001 ')).toEqual({ number: { contains: '1001' } });
        expect(searchCondition('Alpha')).toEqual({ partnerName: { contains: 'Alpha' } });
        expect(searchCondition('   ')).toBeNull();
    });
});
