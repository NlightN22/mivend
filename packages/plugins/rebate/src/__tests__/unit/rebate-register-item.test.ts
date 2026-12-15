import { describe, expect, it } from 'vitest';

import { toAgreementItem, type AgreementRow } from '../../rebate-register-item';

const row = (over: Partial<AgreementRow> = {}): AgreementRow => ({
    uuid: 'u',
    number: '1',
    partnerUuid: 'p',
    partnerId: null,
    partnerName: null,
    status: 'active',
    metric: 'turnover',
    currency: 'RUB',
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    scale: [{ threshold: 100, ratePercent: 1 }],
    goalAmount: null,
    commitmentKind: null,
    commitmentTarget: null,
    commitmentCurrency: null,
    commitmentConsumed: null,
    commitmentState: null,
    factBase: null,
    expectedBonus: null,
    lastSettlementNumber: null,
    lastSettlementPeriodFrom: null,
    lastSettlementPeriodTo: null,
    lastSettlementAmount: null,
    ...over,
});

const volume = (consumed: number | null, state: string | null): AgreementRow =>
    row({
        commitmentKind: 'volume',
        commitmentTarget: 8,
        commitmentConsumed: consumed,
        commitmentState: state,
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

    it('keeps a volume goal as a quantity and caps the fulfilment', () => {
        expect(toAgreementItem(volume(20, 'ON_TRACK'))).toMatchObject({
            goalKind: 'volume',
            goalValue: 8,
            goalCurrency: null,
            goalPercent: 100,
        });
    });

    it.each(['STALE', 'UNAVAILABLE', null])('has no fulfilment for the state %s', state => {
        expect(toAgreementItem(volume(2, state)).goalPercent).toBeNull();
    });

    it('has no fulfilment before the first judgement', () => {
        expect(toAgreementItem(volume(null, 'GRACE')).goalPercent).toBeNull();
    });

    it('has no money goal when the contract currency is unknown', () => {
        const item = toAgreementItem(row({ commitmentKind: 'amount', commitmentTarget: 10 }));
        expect(item).toMatchObject({ goalKind: null, goalValue: null });
    });
});
