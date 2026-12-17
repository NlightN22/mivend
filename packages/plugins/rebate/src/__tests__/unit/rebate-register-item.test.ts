import { describe, expect, it } from 'vitest';

import { toAgreementItem, type AgreementRow } from '../../rebate-register-item';

const row = (over: Partial<AgreementRow> = {}): AgreementRow => ({
    uuid: 'u',
    number: '1',
    partnerUuid: 'p',
    partnerId: null,
    partnerName: null,
    territoryNames: null,
    brandNames: null,
    wholeAssortment: true,
    status: 'active',
    metric: 'turnover',
    currency: 'RUB',
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    scale: [{ threshold: 100, ratePercent: 1 }],
    goalAmount: null,
    factBase: null,
    expectedBonus: null,
    lastSettlementNumber: null,
    lastSettlementPeriodFrom: null,
    lastSettlementPeriodTo: null,
    lastSettlementAmount: null,
    ...over,
});

describe('toAgreementItem', () => {
    it('leaves every figure without a source unknown', () => {
        expect(toAgreementItem(row())).toMatchObject({
            goalKind: null,
            goalValue: null,
            goalPercent: null,
            currentRatePercent: null,
            responsibleName: null,
        });
    });

    it('shows the effective goal as money in the currency of the agreement', () => {
        expect(toAgreementItem(row({ goalAmount: 500000, factBase: 250000 }))).toMatchObject({
            goalKind: 'amount',
            goalValue: 500000,
            goalCurrency: 'RUB',
            goalPercent: 50,
        });
    });

    it('has no goal percent without a fact', () => {
        expect(toAgreementItem(row({ goalAmount: 500000 })).goalPercent).toBeNull();
    });
});
