import { describe, expect, it } from 'vitest';

import { validateDraft, type RebateAgreementDraft } from '../../rebate-agreement-validate';

const rules = { metrics: ['turnover'], intervals: ['quarter', 'year'], maxRatePercent: 10 };
const draft = (patch: Partial<RebateAgreementDraft> = {}): RebateAgreementDraft => ({
    partnerUuid: 'p',
    templateUuid: 't',
    currency: 'RUB',
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    metric: 'turnover',
    scale: [{ threshold: 100, ratePercent: 2 }],
    limitAmount: null,
    goalPartnerCommitmentUuid: null,
    goalAmount: null,
    ...patch,
});

describe('validateDraft', () => {
    it('accepts a complete draft', () => {
        expect(validateDraft(draft(), rules)).toEqual([]);
        expect(validateDraft(draft({ goalAmount: 500, limitAmount: 1000 }), rules)).toEqual([]);
    });

    it.each([
        [{ periodTo: '2026-12-31' }, 'PERIOD_INVALID'],
        [{ periodFrom: '2027-13-40' }, 'PERIOD_INVALID'],
        [{ currency: 'rub' }, 'CURRENCY_INVALID'],
        [{ metric: 'margin' }, 'METRIC_NOT_ALLOWED'],
        [{ settlementInterval: 'week' }, 'INTERVAL_NOT_ALLOWED'],
        [{ goalPartnerCommitmentUuid: 'c', goalAmount: 5 }, 'GOAL_AMBIGUOUS'],
        [{ goalAmount: 1.5 }, 'GOAL_AMOUNT_INVALID'],
        [{ limitAmount: 0 }, 'LIMIT_INVALID'],
        [{ scale: [{ threshold: 1, ratePercent: 11 }] }, 'RATE_ABOVE_TEMPLATE_MAXIMUM'],
        [{ scale: [] }, 'EMPTY'],
    ])('refuses %j with %s', (patch, code) => {
        expect(validateDraft(draft(patch), rules)).toContain(code);
    });

    it('refuses a money goal beside a kilogram scale', () => {
        const volume = { ...rules, metrics: ['volume'] };
        expect(validateDraft(draft({ metric: 'volume' }), volume)).toEqual([]);
        for (const patch of [{ goalAmount: 500 }, { goalPartnerCommitmentUuid: 'c' }]) {
            expect(validateDraft(draft({ metric: 'volume', ...patch }), volume)).toContain(
                'VOLUME_GOAL_NOT_ALLOWED',
            );
        }
    });

    it('does not cap the rate when the template has no ceiling', () => {
        expect(
            validateDraft(draft({ scale: [{ threshold: 1, ratePercent: 50 }] }), {
                ...rules,
                maxRatePercent: undefined,
            }),
        ).toEqual([]);
    });
});
